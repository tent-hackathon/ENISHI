/**
 * L3 — GEB
 * Input: 検証済みの公開地点、照合済みユーザー ID、チェックイン時の端末座標、サーバー時計。
 * Output: 登録地点・地点一覧、本人の滞在、有効滞在のアクセス判定、チェックアウト時のすれ違い、よく行く場所の種類を求める SQL。
 * Pos: [L2](L2.md) 距離判定と滞在トランザクション。
 * Effects/Dependencies: 地点の座標を保存する。チェックイン時の端末座標は距離判定に使い、終了時に地点行をロックしてすれ違いを保存する。
 */
import {
  ENCOUNTER_SECONDS,
  ENCOUNTER_TIMEZONE,
  FREQUENT_PLACE_DAYS,
  MAX_VISIT_HOURS,
  type CheckInInput,
  type Place,
  type Visit,
} from '../shared/contracts';
import type { Database, Sql } from './db';
import { ApiError } from './errors';

type DateValue = Date | string;
interface VisitRow {
  id: string;
  place_id: string;
  checked_in_at: DateValue;
  checked_out_at: DateValue | null;
  discarded: boolean;
}

function visitFromRow(row: VisitRow): Visit {
  return {
    id: row.id,
    placeId: row.place_id,
    checkedInAt: new Date(row.checked_in_at).toISOString(),
    checkedOutAt: row.checked_out_at === null ? null : new Date(row.checked_out_at).toISOString(),
    discarded: row.discarded,
  };
}

export function distanceMeters(from: Pick<CheckInInput, 'latitude' | 'longitude'>, to: Pick<Place, 'latitude' | 'longitude'>) {
  const radians = Math.PI / 180;
  const fromLatitude = from.latitude * radians;
  const toLatitude = to.latitude * radians;
  const halfLatDifference = (toLatitude - fromLatitude) / 2;
  const halfLongDifference = (to.longitude - from.longitude) * radians / 2;
  const haversine = Math.sin(halfLatDifference) ** 2
    + Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(halfLongDifference) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

const placeColumns = 'id, name, description, kind, latitude, longitude, radius_meters as "radiusMeters"';

/**
 * Scalar subquery for `PublicProfile.frequentPlaceKind`: the kind of the public place the user
 * checked in at most during the FREQUENT_PLACE_DAYS days up to `now`, excluding discarded and overlong stays.
 * Ties go to the place checked in at most recently, then to the place ID.
 * `user` must be a qualified column expression and `now` a parameter holding the server clock.
 */
export function frequentPlaceKindSql(user: string, now: string) {
  return `(
    select place.kind from public.enishi_visits visit
    join public.enishi_places place on place.id = visit.place_id and place.enabled
    where visit.user_id = ${user} and not visit.discarded
      and visit.checked_in_at > ${now}::timestamptz - interval '${FREQUENT_PLACE_DAYS} days'
      and visit.checked_in_at <= ${now}::timestamptz
      and coalesce(visit.checked_out_at, ${now}::timestamptz) <= visit.checked_in_at + interval '${MAX_VISIT_HOURS} hours'
    group by place.id, place.kind
    order by count(*) desc, max(visit.checked_in_at) desc, place.id
    limit 1
  )`;
}

// active() intentionally includes abandoned visits so that they can be checked out.
// Access to a place requires this stricter check, in the caller's transaction.
export async function validVisit(sql: Sql, userId: string, placeId: string, clock: () => Date) {
  // Same lock order as checkout: place, then visit. Hold through the operation.
  const [place] = await sql.query(`
    select id from public.enishi_places where id = $1 and enabled for share
  `, [placeId]);
  if (!place) return false;
  const [visit] = await sql.query(`
    select id from public.enishi_visits
    where user_id = $1 and place_id = $2 and checked_out_at is null and not discarded
      and checked_in_at <= $3::timestamptz
      and checked_in_at + $4::int * interval '1 hour' >= $3::timestamptz
    for share
  `, [userId, placeId, clock().toISOString(), MAX_VISIT_HOURS]);
  return Boolean(visit);
}

export function createVisits(db: Database, clock: () => Date) {
  return {
    places: () => db.query<Place>(`
      select ${placeColumns} from public.enishi_places where enabled order by sort_order, id
    `),
    async createPlace(input: Place, source: 'manual' | 'facility' = 'manual') {
      const { id, name, description, kind, latitude, longitude, radiusMeters } = input;
      const [created] = await db.query<Place>(`
        insert into public.enishi_places (id, name, description, kind, latitude, longitude, radius_meters, sort_order)
        select $1, $2, $3, $4, $5, $6, $7, coalesce(max(sort_order), 0) + 1 from public.enishi_places
        on conflict (id) do nothing returning ${placeColumns}
      `, [id, name, description, kind, latitude, longitude, radiusMeters]);
      if (created) return created;

      const [prior] = await db.query<Place>(`
        select ${placeColumns} from public.enishi_places where id = $1 and enabled
      `, [id]);
      // A provider can update its description or coordinates between visits to the same facility.
      if (prior && source === 'facility') return prior;
      if (prior && prior.name === name && prior.description === description && prior.kind === kind
          && prior.latitude === latitude && prior.longitude === longitude && prior.radiusMeters === radiusMeters) {
        return prior;
      }
      throw new ApiError(409, 'PLACE_ID_CONFLICT');
    },
    async active(userId: string) {
      const [row] = await db.query<VisitRow>(`
        select * from public.enishi_visits where user_id = $1 and checked_out_at is null
      `, [userId]);
      return row ? visitFromRow(row) : null;
    },
    async checkIn(userId: string, input: CheckInInput) {
      const [prior] = await db.query<VisitRow>(
        'select * from public.enishi_visits where id = $1 and user_id = $2',
        [input.id, userId],
      );
      if (prior && prior.place_id === input.placeId) return visitFromRow(prior);

      const [place] = await db.query<Place>(`
        select ${placeColumns} from public.enishi_places where id = $1 and enabled
      `, [input.placeId]);
      if (!place) throw new ApiError(404, 'PLACE_NOT_FOUND');
      const distance = distanceMeters(input, place);
      if (distance > place.radiusMeters) {
        throw new ApiError(422, 'TOO_FAR', { distanceMeters: Math.round(distance), radiusMeters: place.radiusMeters });
      }
      const [profile] = await db.query('select 1 from public.enishi_profiles where user_id = $1', [userId]);
      if (!profile) throw new ApiError(409, 'PROFILE_REQUIRED');

      const [row] = await db.query<VisitRow>(`
        insert into public.enishi_visits (id, user_id, place_id, checked_in_at)
        values ($1, $2, $3, $4)
        on conflict do nothing returning *
      `, [input.id, userId, input.placeId, clock().toISOString()]);
      if (row) return visitFromRow(row);

      const [sameRequest] = await db.query<VisitRow>(`
        select * from public.enishi_visits where id = $1 and user_id = $2 and place_id = $3
      `, [input.id, userId, input.placeId]);
      if (sameRequest) return visitFromRow(sameRequest);
      throw new ApiError(409, 'ACTIVE_VISIT');
    },
    async checkOut(userId: string, visitId: string, discard = false) {
      const checkoutTime = clock().toISOString();
      return db.transaction(async (transaction) => {
        // Checkouts at a place serialize until the visit and its encounters commit.
        // The later transaction can see the earlier committed checkout.
        const [place] = await transaction.query<{ id: string }>(`
          select id from public.enishi_places where id = (
            select place_id from public.enishi_visits where id = $1 and user_id = $2
          ) for update
        `, [visitId, userId]);
        if (!place) throw new ApiError(404, 'VISIT_NOT_FOUND');

        const [closed] = await transaction.query<VisitRow>(`
          update public.enishi_visits
          set checked_out_at = greatest(checked_in_at, $3::timestamptz),
            discarded = $4::boolean or $3::timestamptz > checked_in_at + $5::int * interval '1 hour'
          where id = $1 and user_id = $2 and checked_out_at is null
          returning *
        `, [visitId, userId, checkoutTime, discard, MAX_VISIT_HOURS]);
        if (!closed) {
          const [prior] = await transaction.query<VisitRow>(
            'select * from public.enishi_visits where id = $1 and user_id = $2', [visitId, userId],
          );
          if (!prior) throw new ApiError(404, 'VISIT_NOT_FOUND');
          return visitFromRow(prior);
        }

        if (closed.discarded) return visitFromRow(closed);
        await transaction.query(`
          with shared_stays as (
            select other.user_id,
              greatest(own.checked_in_at, other.checked_in_at) as overlap_start,
              least(own.checked_out_at, other.checked_out_at) as overlap_end
            from public.enishi_visits own
            join public.enishi_visits other on other.place_id = own.place_id
              and other.user_id <> own.user_id
              and not other.discarded
              and other.checked_out_at <= other.checked_in_at + $6::int * interval '1 hour'
              and other.checked_out_at >= own.checked_in_at + $3::integer * interval '1 second'
              and other.checked_in_at <= own.checked_out_at - $3::integer * interval '1 second'
            where own.id = $1
          )
          insert into public.enishi_encounters (user_a, user_b, place_id, local_date)
          select least($2::uuid, user_id), greatest($2::uuid, user_id), $5,
            ((overlap_start + $3::integer * interval '1 second') at time zone $4)::date
          from shared_stays
          where overlap_end - overlap_start >= $3::integer * interval '1 second'
          on conflict do nothing
        `, [visitId, userId, ENCOUNTER_SECONDS, ENCOUNTER_TIMEZONE, place.id, MAX_VISIT_HOURS]);
        return visitFromRow(closed);
      });
    },
  };
}
