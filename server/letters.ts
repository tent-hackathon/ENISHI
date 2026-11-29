/**
 * L3 — GEB
 * Input: 認証済み本人 ID、置き手紙の入力、DB とサーバー時計。
 * Output: 権限を確認した置き手紙・返信と削除結果。
 * Pos: [L2](L2.md) 置き手紙のアクセス制御と保存。
 * Effects/Dependencies: 滞在・親手紙をトランザクションでロックし、投稿・返信・削除を確定する。
 */
import {
  LETTER_LIFETIME_MS, type Letter, type LetterDetail, type LetterInput, type LetterPostInput, type LetterReply,
} from '../shared/contracts';
import type { Database, Sql } from './db';
import { ApiError } from './errors';
import { validVisit } from './visits';

type LetterRow = Omit<Letter, 'createdAt' | 'expiresAt' | 'expired'> & {
  createdAt: Date | string; expiresAt: Date | string;
};
type ReplyRow = Omit<LetterReply, 'createdAt'> & { createdAt: Date | string };
const columns = `l.id, l.user_id as "userId", p.nickname, l.place_id as "placeId",
  place.name as "placeName", l.content, l.created_at as "createdAt", l.expires_at as "expiresAt", l.ar_slot as "arSlot",
  (select count(*)::int from public.enishi_letter_replies r where r.letter_id = l.id) as "replyCount"`;
const source = `public.enishi_letters l
  join public.enishi_profiles p on p.user_id = l.user_id
  join public.enishi_places place on place.id = l.place_id`;

export function createLetters(db: Database, clock: () => Date) {
  function fromRow(row: LetterRow): Letter {
    return { ...row, createdAt: new Date(row.createdAt).toISOString(),
      expiresAt: new Date(row.expiresAt).toISOString(), expired: new Date(row.expiresAt) <= clock() };
  }
  async function requireVisit(sql: Sql, userId: string, placeId: string) {
    if (!await validVisit(sql, userId, placeId, clock)) throw new ApiError(403, 'LETTER_CHECK_IN_REQUIRED');
  }
  // Central access boundary for detail/replies; future safety rules belong here
  // and in list filtering. The repository currently has no block model.
  async function accessible(sql: Sql, userId: string, id: string, replying = false) {
    const [row] = await sql.query<LetterRow>(`
      select ${columns} from ${source} where l.id = $1 for share of l
    `, [id]);
    if (!row) throw new ApiError(404, 'LETTER_NOT_FOUND');
    if (replying || row.userId !== userId) {
      await requireVisit(sql, userId, row.placeId);
      if (new Date(row.expiresAt) <= clock()) throw new ApiError(410, 'LETTER_EXPIRED');
    }
    return fromRow(row);
  }
  async function replies(sql: Sql, id: string): Promise<LetterReply[]> {
    const rows = await sql.query<ReplyRow>(`
      select r.id, r.letter_id as "letterId", r.user_id as "userId", p.nickname,
        r.content, r.created_at as "createdAt"
      from public.enishi_letter_replies r join public.enishi_profiles p on p.user_id = r.user_id
      where r.letter_id = $1 order by r.created_at, r.id
    `, [id]);
    return rows.map(row => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }));
  }
  return {
    list: (userId: string, placeId: string) => db.transaction(async sql => {
      await requireVisit(sql, userId, placeId);
      const rows = await sql.query<LetterRow>(`
        select ${columns} from ${source} where l.place_id = $1 and l.expires_at > $2
        order by l.created_at desc, l.id desc
      `, [placeId, clock().toISOString()]);
      return rows.map(fromRow);
    }),
    async mine(userId: string) {
      const rows = await db.query<LetterRow>(`
        select ${columns} from ${source} where l.user_id = $1 order by l.created_at desc, l.id desc
      `, [userId]);
      return rows.map(fromRow);
    },
    post: (userId: string, placeId: string, input: LetterPostInput) => db.transaction(async sql => {
      await requireVisit(sql, userId, placeId);
      const now = clock();
      const [created] = await sql.query<{ id: string }>(`
        insert into public.enishi_letters (user_id, place_id, content, created_at, expires_at, ar_slot)
        values ($1, $2, $3, $4, $5, $6) returning id
      `, [userId, placeId, input.content, now.toISOString(), new Date(now.getTime() + LETTER_LIFETIME_MS).toISOString(), input.arSlot ?? null]);
      return accessible(sql, userId, created.id);
    }),
    detail: (userId: string, id: string): Promise<LetterDetail> => db.transaction(async sql => {
      const letter = await accessible(sql, userId, id);
      const canReply = !letter.expired && await validVisit(sql, userId, letter.placeId, clock);
      const entries = await replies(sql, id);
      return { letter: { ...letter, replyCount: entries.length }, replies: entries, canReply };
    }),
    replies: (userId: string, id: string) => db.transaction(async sql => {
      await accessible(sql, userId, id);
      return replies(sql, id);
    }),
    reply: (userId: string, id: string, input: LetterInput) => db.transaction(async sql => {
      await accessible(sql, userId, id, true);
      const [created] = await sql.query<ReplyRow>(`
        insert into public.enishi_letter_replies (letter_id, user_id, content, created_at)
        values ($1, $2, $3, $4)
        returning id, letter_id as "letterId", user_id as "userId", content, created_at as "createdAt",
          (select nickname from public.enishi_profiles where user_id = $2) as nickname
      `, [id, userId, input.content, clock().toISOString()]);
      return { ...created, createdAt: new Date(created.createdAt).toISOString() };
    }),
    remove: (userId: string, id: string) => db.transaction(async sql => {
      const [letter] = await sql.query<{ user_id: string }>(
        'select user_id from public.enishi_letters where id = $1 for update', [id],
      );
      if (!letter) throw new ApiError(404, 'LETTER_NOT_FOUND');
      if (letter.user_id !== userId) throw new ApiError(403, 'LETTER_FORBIDDEN');
      await sql.query('delete from public.enishi_letters where id = $1', [id]);
    }),
  };
}
