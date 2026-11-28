/**
 * L3 — GEB
 * Input: 本人 ID、すれ違い、同意・メッセージの要求。
 * Output: 候補、会話 ID、参加者向けの履歴ページと送信結果、会話相手との足跡（置き手紙）。
 * Pos: [L2](L2.md) 候補資格、双方同意、会話へのアクセスを判定する。
 * Effects/Dependencies: 同意と会話をトランザクションで確定し、所属を照合してメッセージを読み書きする。足跡は滞在から重なりを再計算し、重なった滞在中にその地点へ投稿された置き手紙を読み取り、時刻を時間帯にまとめて返す。
 */
import {
  CANDIDATE_ENCOUNTERS,
  ENCOUNTER_SECONDS,
  ENCOUNTER_TIMEZONE,
  type Candidate,
  type Conversation,
  type Footprint,
  type Message,
  type MessageInput,
  type MessagePage,
  type TimeBand,
} from '../shared/contracts';
import type { Database } from './db';
import { ApiError } from './errors';

const PAGE_LENGTH = 50;
type MessageRow = Omit<Message, 'createdAt'> & { createdAt: Date | string };
type ConversationRow = Omit<Conversation, 'lastMessageAt'> & { lastMessageAt: Date | string | null };
const messageColumns = 'id, sender_id as "senderId", body, created_at as "createdAt"';

function messageFromRow(row: MessageRow): Message {
  return { ...row, createdAt: new Date(row.createdAt).toISOString() };
}

interface FootprintRow {
  placeId: string;
  localDate: string;
  startHour: number | null;
  mine: string[];
  theirs: string[];
}

export function timeBandOf(hour: number): TimeBand {
  if (hour >= 5 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 14) return 'midday';
  if (hour >= 14 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'evening';
  return 'night';
}

export function createConnections(db: Database) {
  async function assertMembership(userId: string, conversationId: string) {
    const [row] = await db.query(`
      select 1 from public.enishi_conversations
      where id = $1 and $2::uuid in (user_a, user_b)
    `, [conversationId, userId]);
    if (!row) throw new ApiError(404, 'CONVERSATION_NOT_FOUND');
  }

  return {
    candidates: (userId: string) => db.query<Candidate>(`
      with my_encounters as (
        select user_a, user_b, user_b as person_id from public.enishi_encounters where user_a = $1
        union all
        select user_a, user_b, user_a as person_id from public.enishi_encounters where user_b = $1
      ), qualified as (
        select user_a, user_b, person_id, count(*)::integer as encounter_count from my_encounters
        group by user_a, user_b, person_id having count(*) >= $2
      )
      select q.person_id as "personId",
        json_build_object('nickname', p.nickname, 'bio', p.bio) as profile,
        q.encounter_count as "encounterCount",
        coalesce(case when q.user_a = $1 then c.user_a_agreed else c.user_b_agreed end, false) as "myConsent",
        chat.id as "conversationId"
      from qualified q
      join public.enishi_profiles p on p.user_id = q.person_id
      left join public.enishi_consents c on (c.user_a, c.user_b) = (q.user_a, q.user_b)
      left join public.enishi_conversations chat on (chat.user_a, chat.user_b) = (q.user_a, q.user_b)
      order by q.encounter_count desc, q.person_id
    `, [userId, CANDIDATE_ENCOUNTERS]),
    async consent(userId: string, personId: string) {
      return db.transaction(async (transaction) => {
        const [eligible] = await transaction.query(`
          select 1 from public.enishi_encounters
          where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)
          group by user_a, user_b having count(*) >= $3
        `, [userId, personId, CANDIDATE_ENCOUNTERS]);
        if (!eligible) throw new ApiError(404, 'NOT_A_CANDIDATE');

        const [consent] = await transaction.query<{
          user_a: string; user_b: string; user_a_agreed: boolean; user_b_agreed: boolean;
        }>(`
          insert into public.enishi_consents as c (user_a, user_b, user_a_agreed, user_b_agreed)
          values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1::uuid < $2::uuid, $1::uuid > $2::uuid)
          on conflict (user_a, user_b) do update set
            user_a_agreed = c.user_a_agreed or excluded.user_a_agreed,
            user_b_agreed = c.user_b_agreed or excluded.user_b_agreed
          returning *
        `, [userId, personId]);

        if (!(consent.user_a_agreed && consent.user_b_agreed)) return { conversationId: null };
        await transaction.query(`
          insert into public.enishi_conversations (user_a, user_b)
          values ($1, $2) on conflict (user_a, user_b) do nothing
        `, [consent.user_a, consent.user_b]);
        const [conversation] = await transaction.query<{ id: string }>(`
          select id from public.enishi_conversations where user_a = $1 and user_b = $2
        `, [consent.user_a, consent.user_b]);
        return { conversationId: conversation.id };
      });
    },
    async conversations(userId: string): Promise<Conversation[]> {
      const rows = await db.query<ConversationRow>(`
        select c.id, p.user_id as "personId",
          json_build_object('nickname', p.nickname, 'bio', p.bio) as profile,
          last_message.body as "lastMessage", last_message.created_at as "lastMessageAt"
        from public.enishi_conversations c
        join public.enishi_profiles p on p.user_id = case when c.user_a = $1 then c.user_b else c.user_a end
        left join lateral (
          select body, created_at from public.enishi_messages where conversation_id = c.id
          order by created_at desc, id desc limit 1
        ) last_message on true
        where $1::uuid in (c.user_a, c.user_b)
        order by coalesce(last_message.created_at, c.created_at) desc, c.id
      `, [userId]);
      return rows.map(row => ({
        ...row,
        lastMessageAt: row.lastMessageAt === null ? null : new Date(row.lastMessageAt).toISOString(),
      }));
    },
    async footprints(userId: string, conversationId: string): Promise<Footprint[]> {
      const [conversation] = await db.query<{ person_id: string }>(`
        select case when user_a = $2::uuid then user_b else user_a end as person_id
        from public.enishi_conversations where id = $1 and $2::uuid in (user_a, user_b)
      `, [conversationId, userId]);
      if (!conversation) throw new ApiError(404, 'CONVERSATION_NOT_FOUND');

      // Encounters are counted once per pair, place and Japan date. Only letters posted
      // at that place during stays that overlapped by the encounter threshold belong to
      // that encounter. Deleted letters are gone; expired ones still show to the pair.
      const rows = await db.query<FootprintRow>(`
        with shared_stays as (
          select mine.id as mine_id, theirs.id as theirs_id, mine.place_id,
            greatest(mine.checked_in_at, theirs.checked_in_at) as overlap_start
          from public.enishi_visits mine
          join public.enishi_visits theirs on theirs.place_id = mine.place_id
            and theirs.user_id = $2::uuid
            and not theirs.discarded and theirs.checked_out_at is not null
          where mine.user_id = $1::uuid and not mine.discarded and mine.checked_out_at is not null
            and least(mine.checked_out_at, theirs.checked_out_at)
              - greatest(mine.checked_in_at, theirs.checked_in_at) >= $3::integer * interval '1 second'
        ), dated as (
          select *, ((overlap_start + $3::integer * interval '1 second') at time zone $4)::date as local_date
          from shared_stays
        )
        select e.place_id as "placeId", e.local_date::text as "localDate",
          (select extract(hour from (min(d.overlap_start) at time zone $4))::integer
            from dated d where d.place_id = e.place_id and d.local_date = e.local_date) as "startHour",
          coalesce((
            select json_agg(l.content order by l.created_at, l.id) from public.enishi_letters l
            where l.user_id = $1::uuid and l.place_id = e.place_id and exists (
              select 1 from public.enishi_visits v
              where v.user_id = l.user_id and l.created_at between v.checked_in_at and v.checked_out_at
                and v.id in (select d.mine_id from dated d where d.place_id = e.place_id and d.local_date = e.local_date))
          ), '[]'::json) as mine,
          coalesce((
            select json_agg(l.content order by l.created_at, l.id) from public.enishi_letters l
            where l.user_id = $2::uuid and l.place_id = e.place_id and exists (
              select 1 from public.enishi_visits v
              where v.user_id = l.user_id and l.created_at between v.checked_in_at and v.checked_out_at
                and v.id in (select d.theirs_id from dated d where d.place_id = e.place_id and d.local_date = e.local_date))
          ), '[]'::json) as theirs
        from public.enishi_encounters e
        where e.user_a = least($1::uuid, $2::uuid) and e.user_b = greatest($1::uuid, $2::uuid)
        order by e.local_date, "startHour" nulls last, e.place_id
      `, [userId, conversation.person_id, ENCOUNTER_SECONDS, ENCOUNTER_TIMEZONE]);
      return rows.map(row => ({
        placeId: row.placeId,
        localDate: row.localDate,
        timeBand: row.startHour === null ? null : timeBandOf(row.startHour),
        mine: row.mine,
        theirs: row.theirs,
      }));
    },
    async messages(userId: string, conversationId: string, before?: string): Promise<MessagePage> {
      await assertMembership(userId, conversationId);
      const rows = await db.query<MessageRow>(`
        select ${messageColumns} from public.enishi_messages
        where conversation_id = $1
          and ($2::uuid is null or (created_at, id) < (
            select created_at, id from public.enishi_messages where conversation_id = $1 and id = $2
          ))
        order by created_at desc, id desc limit $3
      `, [conversationId, before ?? null, PAGE_LENGTH + 1]);
      const visible = rows.slice(0, PAGE_LENGTH);
      const olderCursor = rows.length > PAGE_LENGTH ? visible[visible.length - 1].id : null;
      return { messages: visible.reverse().map(messageFromRow), olderCursor };
    },
    async send(userId: string, conversationId: string, input: MessageInput) {
      await assertMembership(userId, conversationId);
      const [created] = await db.query<MessageRow>(`
        insert into public.enishi_messages (id, conversation_id, sender_id, body)
        values ($1, $2, $3, $4) on conflict (id) do nothing returning ${messageColumns}
      `, [input.id, conversationId, userId, input.body]);
      if (created) return messageFromRow(created);

      const [existing] = await db.query<MessageRow>(`
        select ${messageColumns} from public.enishi_messages
        where id = $1 and conversation_id = $2 and sender_id = $3 and body = $4
      `, [input.id, conversationId, userId, input.body]);
      if (!existing) throw new ApiError(409, 'MESSAGE_ID_CONFLICT');
      return messageFromRow(existing);
    },
  };
}
