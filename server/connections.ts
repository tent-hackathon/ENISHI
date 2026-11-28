/**
 * L3 — GEB
 * Input: 本人 ID、すれ違い、同意・メッセージの要求。
 * Output: 段階公開した匿名候補、会話 ID、参加者向けの履歴ページと送信結果。
 * Pos: [L2](L2.md) 候補資格、双方同意、会話へのアクセスを判定する。
 * Effects/Dependencies: 公開設定とブロックを照合し、滞在を集計。同意と会話をトランザクションで確定する。
 */
import {
  CANDIDATE_ENCOUNTERS,
  type Candidate,
  type Conversation,
  type Message,
  type MessageInput,
  type MessagePage,
} from '../shared/contracts';
import { readSummary } from './disclosure';
import type { Database } from './db';
import { ApiError } from './errors';

const PAGE_LENGTH = 50;
type MessageRow = Omit<Message, 'createdAt'> & { createdAt: Date | string };
type ConversationRow = Omit<Conversation, 'lastMessageAt'> & { lastMessageAt: Date | string | null };
const messageColumns = 'id, sender_id as "senderId", body, created_at as "createdAt"';

function messageFromRow(row: MessageRow): Message {
  return { ...row, createdAt: new Date(row.createdAt).toISOString() };
}

export function createConnections(db: Database, clock: () => Date = () => new Date()) {
  const anonymousId = "overlay(overlay(md5(p.anonymous_secret::text || ':' || $1::text) placing '4' from 13) placing '8' from 17)::uuid";
  async function resolvePerson(userId: string, personId: string, allowBlocked = false) {
    const [person] = await db.query<{ user_id: string }>(`
      select p.user_id from public.enishi_profiles p
      where (${anonymousId} = $2::uuid or p.user_id = $2::uuid) and p.user_id <> $1::uuid
        and ($3::boolean or not public.enishi_pair_blocked($1::uuid, p.user_id))
    `, [userId, personId, allowBlocked]);
    if (!person) throw new ApiError(404, 'NOT_A_CANDIDATE');
    return person.user_id;
  }
  async function assertMembership(userId: string, conversationId: string) {
    const [row] = await db.query(`
      select 1 from public.enishi_conversations
      where id = $1 and $2::uuid in (user_a, user_b)
        and not public.enishi_pair_blocked(user_a, user_b)
    `, [conversationId, userId]);
    if (!row) throw new ApiError(404, 'CONVERSATION_NOT_FOUND');
  }

  return {
    async candidates(userId: string, staged: boolean): Promise<Candidate[]> {
      const rows = await db.query<{
        personId: string; target: string; nickname: string; bio: string;
        disclosure: { habits: boolean; nickname: boolean; bio: boolean; details: boolean };
        encounterCount: number; myConsent: boolean; conversationId: string | null;
      }>(`
        with pairs as (
          select user_a, user_b, case when user_a = $1 then user_b else user_a end as target,
            count(*)::integer as count from public.enishi_encounters
          where $1::uuid in (user_a, user_b) group by user_a, user_b having count(*) >= $2
        )
        select ${anonymousId} as "personId", p.user_id as target, p.nickname, p.bio, p.disclosure,
          q.count as "encounterCount",
          coalesce(case when q.user_a = $1 then c.user_a_agreed else c.user_b_agreed end, false) as "myConsent",
          case when c.user_a_agreed and c.user_b_agreed then chat.id end as "conversationId"
        from pairs q join public.enishi_profiles p on p.user_id = q.target
        left join public.enishi_consents c on (c.user_a, c.user_b) = (q.user_a, q.user_b)
        left join public.enishi_conversations chat on (chat.user_a, chat.user_b) = (q.user_a, q.user_b)
        where not public.enishi_pair_blocked(q.user_a, q.user_b)
        order by q.count desc, p.user_id
      `, [userId, staged ? 1 : CANDIDATE_ENCOUNTERS]);
      const result: Candidate[] = [];
      for (const row of rows) {
        const stage = Math.min(3, row.encounterCount);
        const candidate: Candidate = {
          personId: row.personId, encounterCount: row.encounterCount, stage,
          remainingEncounters: Math.max(0, (stage === 1 ? 2 : 3) - row.encounterCount),
          canMatch: row.encounterCount >= CANDIDATE_ENCOUNTERS,
          profile: {
            nickname: stage >= 3 && row.disclosure.nickname ? row.nickname : `すれ違った人 ${row.personId.slice(0, 8)}`,
            bio: stage >= 3 && row.disclosure.bio ? row.bio : '',
          },
          myConsent: row.myConsent, conversationId: row.conversationId,
        };
        if ((stage >= 2 && row.disclosure.habits) || (row.conversationId && row.disclosure.details)) {
          const summary = await readSummary(db, row.target, clock());
          if (stage >= 2 && row.disclosure.habits) candidate.habits = { categories: summary.categories, periods: summary.periods };
          if (row.conversationId && row.disclosure.details) candidate.details = {
            spots: summary.spots, timeRanges: summary.timeRanges, weekdays: summary.weekdays,
          };
        }
        result.push(candidate);
      }
      return result;
    },
    async block(userId: string, personId: string) {
      const target = await resolvePerson(userId, personId, true);
      await db.query(`insert into public.enishi_blocks (blocker, blocked) values ($1, $2) on conflict do nothing`, [userId, target]);
    },
    async consent(userId: string, personId: string) {
      personId = await resolvePerson(userId, personId);
      return db.transaction(async (transaction) => {
        const [eligible] = await transaction.query(`
          select 1 from public.enishi_encounters
          where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)
          and not public.enishi_pair_blocked(user_a, user_b)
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
        select c.id, ${anonymousId} as "personId",
          json_build_object('nickname', case when (p.disclosure->>'nickname')::boolean then p.nickname else 'すれ違った人 ' || left((${anonymousId})::text, 8) end, 'bio', case when (p.disclosure->>'bio')::boolean then p.bio else '' end) as profile,
          last_message.body as "lastMessage", last_message.created_at as "lastMessageAt"
        from public.enishi_conversations c
        join public.enishi_profiles p on p.user_id = case when c.user_a = $1 then c.user_b else c.user_a end
        left join lateral (
          select body, created_at from public.enishi_messages where conversation_id = c.id
          order by created_at desc, id desc limit 1
        ) last_message on true
        where $1::uuid in (c.user_a, c.user_b)
          and not public.enishi_pair_blocked(c.user_a, c.user_b)
        order by coalesce(last_message.created_at, c.created_at) desc, c.id
      `, [userId]);
      return rows.map(row => ({
        ...row,
        lastMessageAt: row.lastMessageAt === null ? null : new Date(row.lastMessageAt).toISOString(),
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
