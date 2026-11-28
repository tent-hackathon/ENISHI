/**
 * L3 — GEB
 * Input: 認証済みの本人、会話、対象の地点と日付、時計、要約プロバイダー。
 * Output: 足跡と現在公開中の置き手紙、同じ原文に対応する日本語の共通点。
 * Pos: [L2](L2.md) 足跡の参加資格、滞在との対応、公開期限と要約の再確認。
 * Effects/Dependencies: DB から有効な原文を読み、単一の足跡に限り外部生成を依頼する。
 */
import { createHash } from 'node:crypto';
import { ENCOUNTER_SECONDS, ENCOUNTER_TIMEZONE, type Footprint, type TimeBand } from '../shared/contracts';
import type { Database } from './db';
import { ApiError } from './errors';
import { createSummaryCache, type SummarizeLetters } from './footprint-summaries';

type Card = Pick<Footprint, 'placeId' | 'localDate'>;
interface LetterSource { id: string; content: string }
interface FootprintRow extends Card {
  startHour: number | null;
  first: LetterSource[];
  second: LetterSource[];
  expires: Date | string | null;
}

function timeBandOf(hour: number): TimeBand {
  if (hour >= 5 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 14) return 'midday';
  if (hour >= 14 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'evening';
  return 'night';
}

export function createFootprints(db: Database, clock: () => Date, generate?: SummarizeLetters) {
  const summaries = createSummaryCache(generate);

  async function read(userId: string, conversationId: string, card?: Card) {
    const [pair] = await db.query<{ user_a: string; user_b: string }>(`
      select user_a, user_b from public.enishi_conversations
      where id = $1 and $2::uuid in (user_a, user_b)
        and not public.enishi_pair_blocked(user_a, user_b)
    `, [conversationId, userId]);
    if (!pair) throw new ApiError(404, 'CONVERSATION_NOT_FOUND');
    const now = clock();
    const rows = await db.query<FootprintRow>(`
      with shared_stays as (
        select a.place_id, greatest(a.checked_in_at, b.checked_in_at) as overlap_start,
          a.checked_in_at as a_start, a.checked_out_at as a_end,
          b.checked_in_at as b_start, b.checked_out_at as b_end
        from public.enishi_visits a join public.enishi_visits b on a.place_id = b.place_id
        where a.user_id = $1 and b.user_id = $2 and not a.discarded and not b.discarded
          and a.checked_out_at is not null and b.checked_out_at is not null
          and ($6::text is null or a.place_id = $6)
          and least(a.checked_out_at, b.checked_out_at) - greatest(a.checked_in_at, b.checked_in_at)
            >= $3::integer * interval '1 second'
      ), dated as (
        select *, ((overlap_start + $3::integer * interval '1 second') at time zone $4)::date as local_date
        from shared_stays
      ), stays as (
        select place_id, local_date, $1::uuid as user_id, a_start as start_at, a_end as end_at from dated
        union all
        select place_id, local_date, $2::uuid, b_start, b_end from dated
      ), visible as (
        select distinct s.local_date, l.id, l.place_id, l.user_id, l.content, l.created_at, l.expires_at
        from stays s join public.enishi_letters l on l.place_id = s.place_id and l.user_id = s.user_id
          and l.created_at between s.start_at and s.end_at
        where l.expires_at > $5::timestamptz and ($7::text is null or s.local_date::text = $7)
      ), starts as (
        select local_date, place_id, min(overlap_start) as first_start from dated group by local_date, place_id
      )
      select e.place_id as "placeId", e.local_date::text as "localDate",
        extract(hour from (s.first_start at time zone $4))::integer as "startHour",
        coalesce(json_agg(json_build_object('id', v.id, 'content', v.content) order by v.created_at, v.id)
          filter (where v.user_id = $1), '[]'::json) as first,
        coalesce(json_agg(json_build_object('id', v.id, 'content', v.content) order by v.created_at, v.id)
          filter (where v.user_id = $2), '[]'::json) as second, min(v.expires_at) as expires
      from public.enishi_encounters e
      left join starts s using (local_date, place_id)
      left join visible v using (local_date, place_id)
      where e.user_a = $1 and e.user_b = $2 and ($6::text is null or e.place_id = $6)
        and ($7::text is null or e.local_date::text = $7)
      group by e.local_date, e.place_id, s.first_start
      order by e.local_date, s.first_start nulls last, e.place_id
    `, [pair.user_a, pair.user_b, ENCOUNTER_SECONDS, ENCOUNTER_TIMEZONE, now.toISOString(), card?.placeId ?? null, card?.localDate ?? null]);
    return rows.map(row => {
      const first = row.first.map(letter => letter.content);
      const second = row.second.map(letter => letter.content);
      const isFirst = userId === pair.user_a;
      const footprint: Footprint = {
        placeId: row.placeId, localDate: row.localDate,
        timeBand: row.startHour === null ? null : timeBandOf(row.startHour),
        mine: isFirst ? first : second, theirs: isFirst ? second : first,
      };
      if (row.expires !== null) {
        // Short display leases avoid disclosing a posting time through its seven-day expiry.
        const displayMinute = Math.min(Math.floor(new Date(row.expires).getTime() / 60_000), Math.floor(now.getTime() / 60_000) + 1);
        footprint.expiresAt = new Date(displayMinute * 60_000).toISOString();
      }
      if (generate && first.length && second.length) {
        // Include identity and content. A deleted and reposted letter must change the version.
        footprint.summaryVersion = createHash('sha256')
          .update(JSON.stringify([conversationId, row.placeId, row.localDate, row.first, row.second])).digest('hex');
        footprint.summary = summaries.cached(footprint.summaryVersion);
      }
      return { footprint, first, second };
    });
  }

  return {
    async list(userId: string, conversationId: string) {
      return (await read(userId, conversationId)).map(item => item.footprint);
    },
    async summary(userId: string, conversationId: string, card: Card, requestedVersion?: string) {
      const [current] = await read(userId, conversationId, card);
      if (!current) throw new ApiError(404, 'NOT_FOUND');
      const version = current.footprint.summaryVersion;
      if (!version || (requestedVersion !== undefined && requestedVersion !== version)) return { summary: null };
      if (current.footprint.summary !== undefined) return { summary: current.footprint.summary };
      const summary = await summaries.get(version, userId, current.first, current.second);
      if (summary === null) return { summary: null };
      const [fresh] = await read(userId, conversationId, card);
      return { summary: fresh?.footprint.summaryVersion === version ? summary : null };
    },
  };
}
