/**
 * Input: a verified user ID, selected place, coordinates, and server clock.
 * Output: the user's visit and, on checkout, deduplicated encounter rows.
 * Pos: geofencing and visit transactions. Raw coordinates are never persisted.
 */
import {
  ENCOUNTER_SECONDS,
  ENCOUNTER_TIMEZONE,
  type CheckInInput,
  type Place,
  type Visit,
} from '../shared/contracts';
import type { Database } from './db';
import { ApiError } from './errors';

type DateValue = Date | string;
interface VisitRow {
  id: string;
  place_id: string;
  checked_in_at: DateValue;
  checked_out_at: DateValue | null;
}

function visitFromRow(row: VisitRow): Visit {
  return {
    id: row.id,
    placeId: row.place_id,
    checkedInAt: new Date(row.checked_in_at).toISOString(),
    checkedOutAt: row.checked_out_at === null ? null : new Date(row.checked_out_at).toISOString(),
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

export function createVisits(db: Database, clock: () => Date) {
  return {
    places: () => db.query<Place>(`
      select ${placeColumns} from public.enishi_places where enabled order by sort_order, id
    `),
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
    async checkOut(userId: string, visitId: string) {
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
          set checked_out_at = greatest(checked_in_at, $3::timestamptz)
          where id = $1 and user_id = $2 and checked_out_at is null
          returning *
        `, [visitId, userId, clock().toISOString()]);
        if (!closed) {
          const [prior] = await transaction.query<VisitRow>(
            'select * from public.enishi_visits where id = $1 and user_id = $2', [visitId, userId],
          );
          if (!prior) throw new ApiError(404, 'VISIT_NOT_FOUND');
          return visitFromRow(prior);
        }

        await transaction.query(`
          with shared_stays as (
            select other.user_id,
              greatest(own.checked_in_at, other.checked_in_at) as overlap_start,
              least(own.checked_out_at, other.checked_out_at) as overlap_end
            from public.enishi_visits own
            join public.enishi_visits other on other.place_id = own.place_id
              and other.user_id <> own.user_id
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
        `, [visitId, userId, ENCOUNTER_SECONDS, ENCOUNTER_TIMEZONE, place.id]);
        return visitFromRow(closed);
      });
    },
  };
}
