/**
 * L3 — GEB
 * Input: 実 HTTP API、独立したテストアカウント、制御時計と PostgreSQL 互換 DB。
 * Output: L-01〜L-18、DB 制約・権限・削除整合性の検証。
 * Pos: [L2](L2.md) 置き手紙の統合テスト。
 * Effects/Dependencies: ローカルまたは専用 PostgreSQL を初期化し、テストデータを後片付けする。
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { LETTER_LIFETIME_MS, MAX_VISIT_HOURS, type Letter, type LetterDetail, type LetterReply, type Place, type Session, type Visit } from '../shared/contracts';
import { createApp } from './app';
import { initializeLocalDatabase, openLocalDatabase, openPostgresDatabase } from './db';

test('letters: real API and database acceptance', async t => {
  const url = process.env.ENISHI_TEST_DATABASE_URL;
  const db = url ? openPostgresDatabase(url) : await openLocalDatabase('memory://');
  if (url) await initializeLocalDatabase(db);
  let now = new Date();
  const server = createApp({ db, clock: () => now }).listen(0, '127.0.0.1');
  const users: string[] = [];
  t.after(async () => {
    await new Promise<void>(done => server.close(() => done()));
    try {
      if (url) {
        await db.query('delete from public.enishi_profiles where user_id = any($1::uuid[])', [users]);
        await db.query('delete from enishi_local_auth.accounts where id = any($1::uuid[])', [users]);
      }
    } finally { await db.close(); }
  });
  await new Promise<void>((done, reject) => { server.once('listening', done); server.once('error', reject); });
  const address = server.address();
  assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  async function request<T>(path: string, method = 'GET', user?: Session, body?: object, status = 200): Promise<T> {
    const response = await fetch(base + path, { method,
      headers: { ...(user ? { Authorization: `Bearer ${user.accessToken}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    const data = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`);
    return data as T;
  }
  async function account(nickname: string) {
    const user = await request<Session>('/v1/auth/signup', 'POST', undefined,
      { email: `${randomUUID()}@example.test`, password: 'Letters-test-only-2026' }, 201);
    users.push(user.userId);
    await request('/v1/me', 'PUT', user, { nickname, bio: '' });
    return user;
  }
  const a = await account('投稿者A');
  const b = await account('返信者B');
  const [library, dining] = await request<Place[]>('/v1/places', 'GET', a);
  const path = `/v1/places/${library.id}/letters`;
  const otherPath = `/v1/places/${dining.id}/letters`;
  const checkIn = (user: Session, place = library) => request<Visit>('/v1/visits', 'POST', user,
    { id: randomUUID(), placeId: place.id, latitude: place.latitude, longitude: place.longitude }, 201);
  const checkOut = (user: Session, visit: Visit) => request(`/v1/visits/${visit.id}/checkout`, 'PUT', user);
  let aVisit = await checkIn(a);
  let letter!: Letter;
  let letterPath = '';
  await t.test('L-01 checked-in post; server identity, timestamps and minimal fields', async () => {
    letter = await request<Letter>(path, 'POST', a, { content: '  図書館のおすすめを教えてください。  ', userId: b.userId,
      createdAt: '2000-01-01', expiresAt: '2100-01-01' }, 201);
    letterPath = `/v1/letters/${letter.id}`;
    assert.equal(letter.userId, a.userId);
    assert.equal(letter.content, '図書館のおすすめを教えてください。');
    assert.equal(letter.createdAt, now.toISOString());
    assert.equal(Date.parse(letter.expiresAt) - Date.parse(letter.createdAt), LETTER_LIFETIME_MS);
    assert.deepEqual(Object.keys(letter).sort(), ['id', 'userId', 'nickname', 'placeId', 'placeName', 'content', 'createdAt', 'expiresAt', 'replyCount', 'expired'].sort());
  });
  await t.test('L-02 no check-in cannot post', () => request(path, 'POST', b, { content: '拒否' }, 403));
  await t.test('L-03 another place cannot post', () => request(otherPath, 'POST', a, { content: '拒否' }, 403));
  await t.test('L-04 same-place listing, newest first and counts', async () => {
    now = new Date(now.getTime() + 1);
    const second = await request<Letter>(path, 'POST', a, { content: '新しい手紙' }, 201);
    const list = await request<Letter[]>(path, 'GET', a);
    assert.deepEqual(list.filter(row => row.userId === a.userId).map(row => row.id), [second.id, letter.id]);
    assert.equal(list.find(row => row.id === letter.id)?.replyCount, 0);
  });
  await t.test('L-05 other-place list/detail/replies rejected', async () => {
    const visit = await checkIn(b, dining);
    await request(path, 'GET', b, undefined, 403);
    await request(letterPath, 'GET', b, undefined, 403);
    await request(`${letterPath}/replies`, 'GET', b, undefined, 403);
    await request(`${letterPath}/replies`, 'POST', b, { content: '拒否' }, 403);
    await checkOut(b, visit);
  });
  await checkOut(a, aVisit);
  let bVisit = await checkIn(b);
  await t.test('L-07 A checks out, B reads and replies without matching', async () => {
    assert.equal((await request<LetterDetail>(letterPath, 'GET', b)).canReply, true);
    const reply = await request<LetterReply>(`${letterPath}/replies`, 'POST', b, { content: 'こちらの本がおすすめです。', userId: a.userId }, 201);
    assert.equal(reply.userId, b.userId);
    assert.equal(reply.nickname, '返信者B');
    assert.equal((await request<Letter[]>(path, 'GET', b)).find(row => row.id === letter.id)?.replyCount, 1);
    assert.deepEqual(await request('/v1/conversations', 'GET', b), []);
    assert.deepEqual(await request('/v1/candidates', 'GET', b), []);
  });
  await checkOut(b, bVisit);
  await t.test('L-06 checkout removes other-user access', async () => {
    await request(path, 'GET', b, undefined, 403);
    await request(letterPath, 'GET', b, undefined, 403);
    await request(`${letterPath}/replies`, 'GET', b, undefined, 403);
  });
  await t.test('L-08 replies after checkout rejected, including author', async () => {
    await request(`${letterPath}/replies`, 'POST', b, { content: '拒否' }, 403);
    await request(`${letterPath}/replies`, 'POST', a, { content: '拒否' }, 403);
  });
  await t.test('L-09 author reads replies after checkout', async () => {
    const mine = await request<Letter[]>('/v1/me/letters', 'GET', a);
    assert(mine.every(row => row.userId === a.userId));
    assert.equal(mine.find(row => row.id === letter.id)?.replyCount, 1);
    const detail = await request<LetterDetail>(letterPath, 'GET', a);
    assert.equal(detail.replies[0].content, 'こちらの本がおすすめです。');
    assert.equal(detail.canReply, false);
    assert.equal((await request<LetterReply[]>(`${letterPath}/replies`, 'GET', a)).length, 1);
  });
  aVisit = await checkIn(a);
  await t.test('L-10 201 characters rejected for posts and replies; 200 Unicode accepted', async () => {
    for (const target of [path, `${letterPath}/replies`]) {
      await request(target, 'POST', a, { content: 'あ'.repeat(201) }, 400);
      await request(target, 'POST', a, { content: '😀'.repeat(201) }, 400);
      await request(target, 'POST', a, { content: '😀'.repeat(200) }, 201);
    }
  });
  await t.test('L-11 empty, whitespace, missing and malformed content rejected', async () => {
    for (const target of [path, `${letterPath}/replies`]) {
      for (const content of ['', ' \n\t　\u00a0\ufeff', 'a\u0000b', '\uD800', null, 123]) {
        await request(target, 'POST', a, { content }, 400);
      }
      await request(target, 'POST', a, {}, 400);
    }
    await request('/v1/letters/not-a-uuid', 'GET', a, undefined, 400);
  });
  await t.test('L-13 non-author delete rejected', () => request(letterPath, 'DELETE', b, undefined, 403));
  await checkOut(a, aVisit);
  now = new Date(letter.expiresAt);
  bVisit = await checkIn(b);
  await t.test('L-14 exactly expired letter hidden from other users', async () => {
    assert(!(await request<Letter[]>(path, 'GET', b)).some(row => row.id === letter.id));
    await request(letterPath, 'GET', b, undefined, 410);
    await request(`${letterPath}/replies`, 'GET', b, undefined, 410);
  });
  await t.test('L-15 expired letter rejects new replies', () => request(`${letterPath}/replies`, 'POST', b, { content: '拒否' }, 410));
  await t.test('L-16 expired author history remains visible', async () => {
    const detail = await request<LetterDetail>(letterPath, 'GET', a);
    assert.equal(detail.letter.expired, true);
    assert.equal(detail.replies.length, 2);
    assert.equal(detail.canReply, false);
    assert.equal((await request<LetterReply[]>(`${letterPath}/replies`, 'GET', a)).length, 2);
    assert.equal((await request<Letter[]>('/v1/me/letters', 'GET', a)).find(row => row.id === letter.id)?.expired, true);
  });
  await t.test('L-17 all seven unauthenticated endpoints rejected', async () => {
    for (const [method, target] of [['GET', path], ['POST', path], ['GET', letterPath], ['DELETE', letterPath],
      ['GET', `${letterPath}/replies`], ['POST', `${letterPath}/replies`], ['GET', '/v1/me/letters']]) {
      await request(target, method, undefined, undefined, 401);
    }
  });
  await t.test('L-18 discarded, future, expired visits and disabled places rejected', async () => {
    aVisit = await checkIn(a);
    const fresh = await request<Letter>(path, 'POST', a, { content: '権限テスト' }, 201);
    for (const change of [
      { checked_in_at: now.toISOString(), discarded: true },
      { checked_in_at: new Date(now.getTime() + 1000).toISOString(), discarded: false },
      { checked_in_at: new Date(now.getTime() - MAX_VISIT_HOURS * 3600000 - 1).toISOString(), discarded: false },
    ]) {
      await db.query('update public.enishi_visits set checked_in_at = $2, discarded = $3 where id = $1', [bVisit.id, change.checked_in_at, change.discarded]);
      await request(path, 'GET', b, undefined, 403);
      await request(path, 'POST', b, { content: '拒否' }, 403);
      await request(`/v1/letters/${fresh.id}`, 'GET', b, undefined, 403);
      await request(`/v1/letters/${fresh.id}/replies`, 'GET', b, undefined, 403);
      await request(`/v1/letters/${fresh.id}/replies`, 'POST', b, { content: '拒否' }, 403);
    }
    await db.query('update public.enishi_visits set checked_in_at = $2, discarded = false where id = $1', [bVisit.id, now.toISOString()]);
    // Use a private place so a dedicated shared test DB's seeded places stay untouched.
    const disabledId = `test-${randomUUID()}`;
    await db.query(`insert into public.enishi_places (id, name, description, kind, latitude, longitude, radius_meters, enabled)
      values ($1, '非公開', '', 'culture', 0, 0, 20, false)`, [disabledId]);
    try {
      await db.query('update public.enishi_visits set place_id = $2 where id = $1', [bVisit.id, disabledId]);
      await request(`/v1/places/${disabledId}/letters`, 'GET', b, undefined, 403);
      await request(`/v1/places/${disabledId}/letters`, 'POST', b, { content: '拒否' }, 403);
    } finally {
      await db.query('update public.enishi_visits set place_id = $2 where id = $1', [bVisit.id, library.id]);
      await db.query('delete from public.enishi_places where id = $1', [disabledId]);
    }
    await checkOut(a, aVisit);
  });
  await t.test('DB constraints and direct client/RLS access cannot bypass API', async () => {
    for (const content of ['', ' \n\t　\u00a0\ufeff', '\u2003\u2028\u2029\u202f\u205f', 'あ'.repeat(201)]) {
      await assert.rejects(db.query(`insert into public.enishi_letters (user_id, place_id, content, created_at, expires_at)
        values ($1, $2, $3, $4, $5)`, [a.userId, library.id, content, now.toISOString(), new Date(now.getTime() + LETTER_LIFETIME_MS).toISOString()]));
      await assert.rejects(db.query('insert into public.enishi_letter_replies (letter_id, user_id, content) values ($1, $2, $3)', [letter.id, a.userId, content]));
    }
    await assert.rejects(db.query('insert into public.enishi_letter_replies (letter_id, user_id, content) values ($1, $2, $3)', [randomUUID(), a.userId, '親なし']));
    for (const role of ['anon', 'authenticated']) {
      for (const table of ['enishi_letters', 'enishi_letter_replies']) {
        for (const statement of [`select * from public.${table}`, `delete from public.${table}`, `update public.${table} set content = '不正'`, `insert into public.${table} (content) values ('不正')`]) {
          await assert.rejects(db.transaction(async sql => {
            await sql.query(`set local role ${role}`);
            await sql.query("select set_config('request.jwt.claim.sub', $1, true)", [a.userId]);
            await sql.query(statement);
          }), (error: unknown) => (error as { code: string }).code === '42501');
        }
      }
    }
    const rows = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname in ('enishi_letters', 'enishi_letter_replies')");
    assert.equal(rows.length, 2);
    assert(rows.every(row => row.relrowsecurity));
  });
  await t.test('L-12 author deletes after checkout; replies cascade and disappear for everyone', async () => {
    await request(letterPath, 'DELETE', a, undefined, 204);
    await request(letterPath, 'DELETE', a, undefined, 404);
    for (const user of [a, b]) {
      await request(letterPath, 'GET', user, undefined, 404);
      await request(`${letterPath}/replies`, 'GET', user, undefined, 404);
      await request(`${letterPath}/replies`, 'POST', user, { content: '削除後' }, 404);
    }
    assert.deepEqual(await db.query('select id from public.enishi_letter_replies where letter_id = $1', [letter.id]), []);
    assert(!(await request<Letter[]>('/v1/me/letters', 'GET', a)).some(row => row.id === letter.id));
  });
  await t.test('Web CORS preflight permits DELETE', async () => {
    const response = await fetch(base + letterPath, { method: 'OPTIONS', headers: {
      Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'DELETE', 'Access-Control-Request-Headers': 'authorization',
    } });
    assert.equal(response.status, 204);
    assert(response.headers.get('access-control-allow-methods')?.includes('DELETE'));
  });
  await t.test('a block hides each author and their replies in both directions, including reply counts', async () => {
    const third = await account('同じ場所にいるC');
    await checkIn(a);
    await checkIn(third);
    const post = (user: Session) => request<Letter>(path, 'POST', user, { content: '同じ日に書いた手紙' }, 201);
    const [aLetter, bLetter, thirdLetter] = await Promise.all([a, b, third].map(post));
    const detailPath = (item: Letter) => `/v1/letters/${item.id}`;
    const reply = (item: Letter, user: Session) =>
      request<LetterReply>(`${detailPath(item)}/replies`, 'POST', user, { content: '公開中の返信' }, 201);
    await reply(aLetter, b);
    await reply(bLetter, a);
    for (const user of [a, b, third]) await reply(thirdLetter, user);
    assert.equal((await request<LetterDetail>(detailPath(thirdLetter), 'GET', a)).replies.length, 3);

    await request(`/v1/candidates/${b.userId}/block`, 'PUT', a, undefined, 204);
    for (const [viewer, own, hidden] of [[a, aLetter, bLetter], [b, bLetter, aLetter]] as const) {
      const list = await request<Letter[]>(path, 'GET', viewer);
      assert(!list.some(item => item.id === hidden.id));
      assert.equal(list.find(item => item.id === thirdLetter.id)?.replyCount, 2);
      const ownHistory = await request<Letter[]>('/v1/me/letters', 'GET', viewer);
      assert.equal(ownHistory.find(item => item.id === own.id)?.replyCount, 0);
      assert.deepEqual((await request<LetterDetail>(detailPath(own), 'GET', viewer)).replies, []);
      await request(detailPath(hidden), 'GET', viewer, undefined, 404);
      await request(detailPath(hidden), 'DELETE', viewer, undefined, 404);
      await request(`${detailPath(hidden)}/replies`, 'GET', viewer, undefined, 404);
      await request(`${detailPath(hidden)}/replies`, 'POST', viewer, { content: '非公開の相手への返信' }, 404);
      const thread = await request<LetterDetail>(detailPath(thirdLetter), 'GET', viewer);
      assert.equal(thread.letter.replyCount, 2);
      assert.deepEqual(new Set(thread.replies.map(entry => entry.userId)), new Set([viewer.userId, third.userId]));
      assert.deepEqual(await request(`${detailPath(thirdLetter)}/replies`, 'GET', viewer), thread.replies);
    }
    assert.equal((await request<LetterDetail>(detailPath(thirdLetter), 'GET', third)).replies.length, 3);
  });
});
