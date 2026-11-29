/**
 * L3 — GEB
 * Input: テスト用ユーザー、制御した時計、PGlite または専用 PostgreSQL。
 * Output: API の状態遷移・権限・再起動後の保存に対するアサーション。
 * Pos: [L2](L2.md) サービスと DB をまたぐ統合テスト。
 * Effects/Dependencies: HTTP リスナーと DB を開閉し、テストデータと一時ディレクトリを作成する。
 */
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { test } from 'node:test';
import type {
  Candidate, Conversation, ErrorResponse, Footprint, Letter, Me, Message, MessagePage, Place, Session, Visit,
} from '../shared/contracts';
import { createApp } from './app';
import { createLocalAuth, createSupabaseAuth } from './auth';
import { createDeepSeekSummarizer } from './footprint-summaries';
import { createPlaceInput, datingIntentionText, LETTER_LIFETIME_MS, MAX_VISIT_HOURS } from '../shared/contracts';
import { createVisits, distanceMeters } from './visits';
import { initializeLocalDatabase, openLocalDatabase, openPostgresDatabase, type Database } from './db';

test('accounts, geofence, concurrent visits, cross-place matches and private conversation', async (context) => {
  const url: string | undefined = process.env.ENISHI_TEST_DATABASE_URL;
  const db = url ? openPostgresDatabase(url) : await openLocalDatabase('memory://');
  const testUserIds: string[] = [];
  const testPlaceId = randomUUID();
  let server: Server | undefined;
  context.after(async () => {
    try {
      await new Promise<void>(done => server ? server.close(() => done()) : done());
      if (url && testUserIds.length) {
        await db.transaction(async (transaction) => {
          await transaction.query('delete from public.enishi_profiles where user_id = any($1::uuid[])', [testUserIds]);
          await transaction.query('delete from enishi_local_auth.accounts where id = any($1::uuid[])', [testUserIds]);
          await transaction.query('delete from public.enishi_places where id = $1', [testPlaceId]);
        });
      }
    } finally {
      await db.close();
    }
  });
  if (url) await initializeLocalDatabase(db);

  // Isolate the simulated calendar from visits left by interrupted test runs.
  const dayZero = Date.UTC(2030, 0, 1) + 86_400_000 * randomInt(100_000);
  const currentDate = new Date(dayZero).toISOString().slice(0, 10);
  const nextDate = new Date(dayZero + 86_400_000).toISOString().slice(0, 10);
  const at = (time: string) => `${currentDate}T${time}:00.000Z`;
  let now = new Date(at('03:00'));
  const modelInputs: string[][][] = [];
  let modelReply: () => Promise<string | null> = async () => null;
  const app = createApp({ db, clock: () => now, summarizeLetters: async (first, second) => {
    modelInputs.push([first, second]);
    return modelReply();
  } });
  const testServer = app.listen(0, '127.0.0.1');
  server = testServer;
  await new Promise<void>((done, reject) => {
    testServer.once('listening', done);
    testServer.once('error', reject);
  });
  const address = testServer.address();
  assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  async function request<T>(path: string, method = 'GET', session?: Session, body?: object, expected = 200) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = response.status === 204 ? null : await response.json();
    assert.equal(response.status, expected, `${method} ${path} ${JSON.stringify(data)}`);
    return data as T;
  }

  const prefix = randomUUID().slice(0, 12);
  const password = 'Local-preview-only-2026';
  async function signUp(label: string) {
    const session = await request<Session>('/v1/auth/signup', 'POST', undefined, { email: `${label}-${prefix}@example.test`, password }, 201);
    testUserIds.push(session.userId);
    return session;
  }
  function checkInInput(place: Place, id: string = randomUUID()) {
    return { id, placeId: place.id, latitude: place.latitude, longitude: place.longitude };
  }
  const checkOut = (user: Session, id: string) => request<Visit>(`/v1/visits/${id}/checkout`, 'PUT', user);
  const checkIn = (user: Session, place: Place, id?: string) =>
    request<Visit>('/v1/visits', 'POST', user, checkInInput(place, id), 201);
  const candidates = (user: Session) => request<Candidate[]>('/v1/candidates', 'GET', user);

  async function stayTogether(a: Session, b: Session, place: Place, time: string, seconds: number, secondPlace = place) {
    now = new Date(time);
    const [first, second] = await Promise.all([checkIn(a, place), checkIn(b, secondPlace)]);
    assert.equal(first.checkedInAt, now.toISOString());
    assert.equal(second.checkedOutAt, null);
    now = new Date(now.getTime() + seconds * 1000);
    const [closedA, closedB] = await Promise.all([checkOut(a, first.id), checkOut(b, second.id)]);
    assert.equal(closedA.checkedOutAt, now.toISOString());
    assert.equal(closedB.checkedOutAt, now.toISOString());
    assert.deepEqual(await checkOut(a, first.id), closedA);
  }

  assert.deepEqual(await request('/health'), { ok: true, mode: 'local' });
  assert.equal((await request<ErrorResponse>('/v1/me', 'GET', undefined, undefined, 401)).error.code, 'UNAUTHENTICATED');

  let [a, b, c] = await Promise.all([signUp('a'), signUp('b'), signUp('c')]);
  assert.equal(new Set([a.userId, b.userId, c.userId]).size, 3);
  const initialPlaces = await request<Place[]>('/v1/places', 'GET', a);
  const seedIds = ['kit-library', 'kit-dining', 'kit-west-gate'];
  const seeded = initialPlaces.filter(place => seedIds.includes(place.id));
  assert.deepEqual(seeded.map(place => place.id), seedIds);
  const [library, dining, gate] = seeded;
  assert.deepEqual(seeded.map(place => place.radiusMeters), [75, 75, 75]);
  assert.equal((await request<ErrorResponse>('/v1/visits', 'POST', a, checkInInput(library), 409)).error.code, 'PROFILE_REQUIRED');
  const newPlace = { id: testPlaceId, name: '  展示ホール  ', latitude: 35.04, longitude: 135.77 };
  await context.test('signed-in users can publish a place and retry the same request', async () => {
    const path = '/v1/places';
    await request(path, 'POST', undefined, newPlace, 401);
    for (const invalid of [
      { id: library.id }, { name: '　' }, { name: 'a'.repeat(61) }, { description: 'a'.repeat(201) },
      { name: 'a\u0000b' }, { description: '\uD800' }, { kind: 'unknown' }, { latitude: -91 },
      { longitude: 181 }, { longitude: '' }, { radiusMeters: 9 }, { radiusMeters: 201 }, { radiusMeters: 10.5 },
    ]) {
      const error = await request<ErrorResponse>(path, 'POST', a, { ...newPlace, ...invalid }, 400);
      assert.equal(error.error.code, 'INVALID_INPUT');
    }
    const [created, retried] = await Promise.all([
      request<Place>(path, 'POST', a, { ...newPlace, radiusMeters: 50 }, 201),
      request<Place>(path, 'POST', a, { ...newPlace, radiusMeters: 100 }, 201),
    ]);
    assert.deepEqual(created, {
      ...newPlace, name: '展示ホール', description: '', kind: 'culture', radiusMeters: 75,
    });
    assert.deepEqual(retried, created);
    assert.deepEqual(await request<Place>(path, 'POST', a, newPlace, 201), created);
    const conflict = await request<ErrorResponse>(path, 'POST', b, { ...newPlace, name: '別の場所' }, 409);
    assert.equal(conflict.error.code, 'PLACE_ID_CONFLICT');
    const places = await request<Place[]>(path, 'GET', b);
    assert.deepEqual(places.filter(place => place.id === testPlaceId), [created]);
    assert(places.findIndex(place => place.id === gate.id) < places.findIndex(place => place.id === testPlaceId));
  });
  await Promise.all([
    request<Me>('/v1/me', 'PUT', a, { nickname: '青木', bio: '図書館によくいます。' }),
    request<Me>('/v1/me', 'PUT', b, { nickname: '田中', bio: '建築を勉強しています。' }),
    request<Me>('/v1/me', 'PUT', c, { nickname: '山本', bio: '' }),
  ]);
  await context.test('another account can check in at the new place within its radius', async () => {
    const input = { id: randomUUID(), placeId: testPlaceId, latitude: newPlace.latitude, longitude: newPlace.longitude };
    const far = await request<ErrorResponse>('/v1/visits', 'POST', b, { ...input, latitude: input.latitude + 0.1 }, 422);
    assert.equal(far.error.code, 'TOO_FAR');
    const visit = await request<Visit>('/v1/visits', 'POST', b, input, 201);
    assert.equal(visit.placeId, testPlaceId);
    await checkOut(b, visit.id);
  });
  await context.test('overlapping geofences register only the selected place', async () => {
    const midpoint = {
      latitude: (dining.latitude + gate.latitude) / 2,
      longitude: (dining.longitude + gate.longitude) / 2,
    };
    for (const selected of [dining, gate]) {
      assert(distanceMeters(midpoint, selected) < selected.radiusMeters);
      const input = { ...checkInInput(selected), ...midpoint };
      const visit = await request<Visit>('/v1/visits', 'POST', a, input, 201);
      assert.equal(visit.placeId, selected.id);
      await checkOut(a, visit.id);
    }
    const atGate = { ...checkInInput(gate), placeId: dining.id };
    const rejected = await request<ErrorResponse>('/v1/visits', 'POST', a, atGate, 422);
    assert.equal(rejected.error.code, 'TOO_FAR');
  });

  await request('/v1/auth/logout', 'POST', a, undefined, 204);
  await request('/v1/me', 'GET', a, undefined, 401);
  const aId = a.userId;
  a = await request<Session>('/v1/auth/login', 'POST', undefined, { email: `a-${prefix}@example.test`, password });
  assert.equal(a.userId, aId);
  // a has one check-in each at the dining hall and the gate at the same time: ties fall back to the place ID.
  assert.deepEqual((await request<Me>('/v1/me', 'GET', a)).profile, {
    nickname: '青木', bio: '図書館によくいます。', gender: null, oppositeGenderOnly: false, femaleLedMatching: true, datingIntentionLevel: null,
    frequentPlaceKind: 'dining',
  });
  assert.equal((await request<Me>('/v1/me', 'GET', b)).profile?.nickname, '田中');

  await context.test('profiles show the kind of the place checked in at most in the last 30 days', async () => {
    const kind = async () => (await request<Me>('/v1/me', 'GET', c)).profile?.frequentPlaceKind;
    async function stay(place: Place, time: string, discard = false) {
      now = new Date(time);
      const visit = await checkIn(c, place);
      now = new Date(now.getTime() + 600_000);
      await request<Visit>(`/v1/visits/${visit.id}/checkout`, 'PUT', c, discard ? { discard: true } : undefined);
    }
    assert.equal(await kind(), null);
    const longAgo = new Date(dayZero - 31 * 86_400_000).toISOString().slice(0, 10);
    for (const time of ['01:00', '02:00', '03:00']) await stay(gate, `${longAgo}T${time}:00.000Z`);
    await stay(dining, at('01:00'));
    await stay(library, at('01:20'), true);
    // Stays from 31 days ago and the discarded stay do not count.
    assert.equal(await kind(), 'dining');
    await stay(library, at('01:40'));
    await stay(library, at('02:00'));
    assert.equal(await kind(), 'culture');
    await stay(gate, at('02:20'));
    await stay(gate, at('02:40'));
    // Equal counts go to the place checked in at most recently.
    assert.equal(await kind(), 'gate');
    assert.deepEqual((await request<Me>('/v1/me', 'PUT', c, { nickname: '山本', bio: '' })).profile, {
      nickname: '山本', bio: '', gender: null, oppositeGenderOnly: false, femaleLedMatching: true, datingIntentionLevel: null,
      frequentPlaceKind: 'gate',
    });
    now = new Date(at('01:00'));
    assert.equal(await kind(), 'dining', 'stays after the server clock do not count');
    now = new Date(at('03:00'));
    const open = await checkIn(c, library);
    now = new Date(now.getTime() + MAX_VISIT_HOURS * 3_600_000);
    assert.equal(await kind(), 'culture', 'an open stay counts at the exact duration limit');
    now = new Date(now.getTime() + 1);
    assert.equal(await kind(), 'gate', 'an expired open stay stops counting before checkout, while valid past stays still count');
    assert.equal((await checkOut(c, open.id)).discarded, true);
    assert.equal(await kind(), 'gate');
    now = new Date(at('03:00'));
  });

  const tooFar = await request<ErrorResponse>('/v1/visits', 'POST', a, { ...checkInInput(library), latitude: 0 }, 422);
  assert.equal(tooFar.error.code, 'TOO_FAR');
  assert(tooFar.error.distanceMeters! > library.radiusMeters);
  assert.equal(tooFar.error.radiusMeters, 75);
  const nearBoundary = (meters: number) => ({
    ...checkInInput(library), latitude: library.latitude + meters / 6_371_008.8 * 180 / Math.PI,
  });
  const outside = await request<ErrorResponse>('/v1/visits', 'POST', a, nearBoundary(75.01), 422);
  assert.equal(outside.error.code, 'TOO_FAR');
  assert.equal(outside.error.radiusMeters, 75);
  const inside = await request<Visit>('/v1/visits', 'POST', a, nearBoundary(74.99), 201);
  await request(`/v1/visits/${inside.id}/checkout`, 'PUT', a, { discard: true });

  await request('/v1/visits', 'POST', a, { ...checkInInput(library), latitude: 91 }, 400);

  async function encounters() {
    return db.query<{ place_id: string; local_date: string }>(`
      select place_id, local_date::text from public.enishi_encounters
      where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)
      order by local_date, place_id
    `, [a.userId, b.userId]);
  }

  const duplicateId = randomUUID();
  const [duplicateA, duplicateB] = await Promise.all([checkIn(a, library, duplicateId), checkIn(a, library, duplicateId)]);
  assert.deepEqual(duplicateA, duplicateB);
  assert.deepEqual(await request<Visit>('/v1/visits/active', 'GET', a), duplicateA);
  assert.equal((await request<ErrorResponse>('/v1/visits', 'POST', a, checkInInput(dining), 409)).error.code, 'ACTIVE_VISIT');
  assert.equal((await request<ErrorResponse>(`/v1/visits/${duplicateId}/checkout`, 'PUT', b, undefined, 404)).error.code, 'VISIT_NOT_FOUND');
  await checkOut(a, duplicateId);

  await stayTogether(a, b, library, at('03:10'), 299);
  await stayTogether(a, b, library, at('03:20'), 600, dining);
  assert.deepEqual(await encounters(), []);

  await stayTogether(a, b, library, at('03:40'), 300);
  assert.equal((await encounters()).length, 1);
  await stayTogether(a, b, library, at('04:00'), 600);
  assert.equal((await encounters()).length, 1);
  await stayTogether(a, b, dining, at('04:20'), 300);
  assert.equal((await encounters()).length, 2);
  assert.deepEqual(await candidates(a), []);
  assert.equal((await request<ErrorResponse>(`/v1/candidates/${b.userId}/consent`, 'PUT', a, undefined, 404)).error.code, 'NOT_A_CANDIDATE');

  await stayTogether(a, b, library, at('14:58'), 300);
  assert.deepEqual(await encounters(), [
    { place_id: dining.id, local_date: currentDate },
    { place_id: library.id, local_date: currentDate },
    { place_id: library.id, local_date: nextDate },
  ]);
  assert.deepEqual(await candidates(a), [{
    personId: b.userId, encounterCount: 3, myConsent: false, conversationId: null,
    profile: { nickname: '田中', bio: '建築を勉強しています。', frequentPlaceKind: 'culture' }, canWithdraw: false,
  }]);
  assert.equal((await candidates(b))[0].personId, a.userId);
  assert.deepEqual(await candidates(c), []);

  const consent = (user: Session, person: Session) =>
    request<{ conversationId: string | null }>(`/v1/candidates/${person.userId}/consent`, 'PUT', user);
  assert.deepEqual(await consent(a, b), { conversationId: null });
  assert.equal((await candidates(a))[0].myConsent, true);
  assert.equal((await candidates(b))[0].myConsent, false);
  assert.deepEqual(await request('/v1/conversations', 'GET', a), []);
  assert.deepEqual(await request('/v1/conversations', 'GET', b), []);
  const consents = await Promise.all([consent(b, a), consent(b, a), consent(a, b)]);
  const id = consents[0].conversationId;
  assert(id);
  assert(consents.filter(result => result.conversationId === id).length >= 2);
  assert.equal((await request<Conversation[]>('/v1/conversations', 'GET', a))[0].id, id);
  assert.equal((await request<Conversation[]>('/v1/conversations', 'GET', b))[0].profile.frequentPlaceKind, 'culture');
  assert.equal((await request<Conversation[]>('/v1/conversations', 'GET', b))[0].id, id);
  assert.deepEqual(await request('/v1/conversations', 'GET', c), []);

  const chatPath = `/v1/conversations/${id}/messages`;
  await request(chatPath, 'GET', c, undefined, 404);
  await request(chatPath, 'POST', c, { id: randomUUID(), body: '拒否される送信' }, 404);
  const message = { id: randomUUID(), body: '明日も図書館に行きますか？' };
  const [sent, repeated] = await Promise.all([
    request<Message>(chatPath, 'POST', a, message, 201),
    request<Message>(chatPath, 'POST', a, message, 201),
  ]);
  assert.deepEqual(repeated, sent);
  assert.equal((await request<MessagePage>(chatPath, 'GET', b)).messages[0].body, message.body);
  const reply = await request<Message>(chatPath, 'POST', b, { id: randomUUID(), body: 'はい、午後に行きます。' }, 201);
  assert.deepEqual((await request<MessagePage>(chatPath, 'GET', a)).messages.map(entry => entry.id), [sent.id, reply.id]);
  await request(chatPath, 'POST', a, { ...message, body: '同じ ID の別メッセージ' }, 409);

  async function rowsVisibleTo(user: Session) {
    return db.transaction(async (transaction) => {
      await transaction.query('set local role authenticated');
      await transaction.query("select set_config('request.jwt.claim.sub', $1, true)", [user.userId]);
      return transaction.query<{ id: string }>('select id from public.enishi_messages where conversation_id = $1', [id]);
    });
  }
  assert.equal((await rowsVisibleTo(a)).length, 2);
  assert.equal((await rowsVisibleTo(b)).length, 2);
  assert.deepEqual(await rowsVisibleTo(c), []);

  await db.query(`
    insert into public.enishi_messages (id, conversation_id, sender_id, body, created_at)
    select gen_random_uuid(), $1, $2, 'ページ ' || n, clock_timestamp() + n * interval '1 second'
    from generate_series(1, 50) as samples(n)
  `, [id, a.userId]);
  const page = await request<MessagePage>(chatPath, 'GET', b);
  assert.equal(page.messages.length, 50);
  assert(page.olderCursor);
  const older = await request<MessagePage>(`${chatPath}?before=${page.olderCursor}`, 'GET', b);
  assert.deepEqual(older.messages.map(entry => entry.id), [sent.id, reply.id]);
  assert.equal(older.olderCursor, null);

  // An abandoned visit must not count in either checkout order.
  now = new Date(dayZero + 2 * 86_400_000);
  const abandoned = await checkIn(c, library);
  for (let day = 1; day <= 3; day++) {
    now = new Date(now.getTime() + 86_400_000);
    const other = await checkIn(a, library);
    now = new Date(now.getTime() + 300_000);
    if (day === 3) {
      assert.equal((await checkOut(c, abandoned.id)).discarded, true);
      assert.equal((await checkOut(c, abandoned.id)).discarded, true);
    }
    await checkOut(a, other.id);
  }
  async function countWithC() {
    const [row] = await db.query<{ count: number }>(
      'select count(*)::int as count from public.enishi_encounters where $1::uuid in (user_a, user_b)', [c.userId],
    );
    return row.count;
  }
  assert.equal(await countWithC(), 0);

  for (const [extraMs, discard] of [[0, true], [1, false], [0, false]] as const) {
    now = new Date(now.getTime() + 86_400_000);
    const [first, second] = await Promise.all([checkIn(c, gate), checkIn(a, gate)]);
    now = new Date(now.getTime() + MAX_VISIT_HOURS * 3_600_000 + extraMs);
    const ended = await request<Visit>(`/v1/visits/${first.id}/checkout`, 'PUT', c, { discard });
    assert.equal(ended.discarded, discard || extraMs > 0);
    await checkOut(a, second.id);
    assert.equal(await countWithC(), ended.discarded ? 0 : 1);
  }

  // Letters (置き手紙) reach the pair as footprints only through their conversation,
  // only from stays that overlapped, and never once the writer deletes them.
  const noteDay = dayZero + 20 * 86_400_000;
  const noteDate = new Date(noteDay).toISOString().slice(0, 10);
  const postLetter = (user: Session, place: Place, content: string) =>
    request<Letter>(`/v1/places/${place.id}/letters`, 'POST', user, { content }, 201);

  now = new Date(noteDay + 6 * 3_600_000);
  const lonelyB = await checkIn(b, dining);
  await postLetter(b, dining, '一人で食堂にいた');
  now = new Date(now.getTime() + 600_000);
  await checkOut(b, lonelyB.id);

  now = new Date(noteDay + 8 * 3_600_000);
  const [sharedA, sharedB] = await Promise.all([checkIn(a, library), checkIn(b, library)]);
  const curryA = await postLetter(a, library, '学食のカレーに長い列ができていた');
  const removed = await postLetter(a, library, '消える置き手紙');
  await request(`/v1/letters/${removed.id}`, 'DELETE', a, undefined, 204);
  now = new Date(now.getTime() + 60_000);
  const curryB = await postLetter(b, library, 'カレーの列が長かった');
  now = new Date(now.getTime() + 540_000);
  // A letter posted at the instant one stay ends and the next begins counts once.
  await postLetter(a, library, '席を立って、また座った');
  await checkOut(a, sharedA.id);
  const againA = await checkIn(a, library);
  now = new Date(now.getTime() + 600_000);
  await Promise.all([checkOut(a, againA.id), checkOut(b, sharedB.id)]);

  now = new Date(noteDay + 9 * 3_600_000);
  const lonelyA = await checkIn(a, library);
  await postLetter(a, library, 'あとから一人で来た');
  now = new Date(now.getTime() + 600_000);
  await checkOut(a, lonelyA.id);

  const footprintsPath = `/v1/conversations/${id}/footprints`;
  const footprints = (viewer: Session) => request<Footprint[]>(footprintsPath, 'GET', viewer);
  const card = async (date: string, viewer = a) => {
    const found = (await footprints(viewer)).find(row => row.localDate === date && row.placeId === library.id);
    assert(found, `expected a footprint at ${library.id} on ${date}`);
    return found;
  };
  const originals = ({ placeId, localDate, timeBand, mine, theirs }: Footprint) => ({ placeId, localDate, timeBand, mine, theirs });
  assert.deepEqual((await footprints(a)).map(originals), [
    { placeId: library.id, localDate: currentDate, timeBand: 'midday', mine: [], theirs: [] },
    { placeId: dining.id, localDate: currentDate, timeBand: 'midday', mine: [], theirs: [] },
    { placeId: library.id, localDate: nextDate, timeBand: 'night', mine: [], theirs: [] },
    { placeId: library.id, localDate: noteDate, timeBand: 'evening', mine: [curryA.content, '席を立って、また座った'], theirs: [curryB.content] },
  ]);
  assert.deepEqual(originals(await card(noteDate, b)), {
    placeId: library.id, localDate: noteDate, timeBand: 'evening', mine: [curryB.content], theirs: [curryA.content, '席を立って、また座った'],
  });
  assert.equal((await request<ErrorResponse>(footprintsPath, 'GET', c, undefined, 404)).error.code, 'CONVERSATION_NOT_FOUND');

  const summaryPath = (date: string) => `${footprintsPath}/${library.id}/${date}/summary`;
  const summary = (date: string, viewer: Session) =>
    request<{ summary: string | null }>(summaryPath(date), 'GET', viewer);
  const match = '二人とも学食のカレーに長い列ができていたと書いています。';
  await context.test('an API without a summary provider still serves both original letters', async t => {
    const offline = createApp({ db, clock: () => now }).listen(0, '127.0.0.1');
    t.after(() => new Promise<void>(resolve => offline.close(() => resolve())));
    await new Promise<void>(resolve => offline.once('listening', resolve));
    const address = offline.address();
    assert(address && typeof address === 'object');
    const origin = `http://127.0.0.1:${address.port}`;
    async function read(path: string) {
      const response = await fetch(origin + path, { headers: { Authorization: `Bearer ${b.accessToken}` } });
      assert.equal(response.status, 200);
      return response.json();
    }
    const rows: Footprint[] = await read(footprintsPath);
    const row = rows.find(value => value.localDate === noteDate && value.placeId === library.id);
    assert(row);
    assert.deepEqual(row.mine, [curryB.content]);
    assert.deepEqual(row.theirs, [curryA.content, '席を立って、また座った']);
    assert.equal(row.summaryVersion, undefined);
    assert.deepEqual(await read(summaryPath(noteDate)), { summary: null });
  });
  await context.test('only both participants with originals on both sides can generate a shared summary', async () => {
    await request(summaryPath(noteDate), 'GET', undefined, undefined, 401);
    const outsider = await request<ErrorResponse>(summaryPath(noteDate), 'GET', c, undefined, 404);
    assert.equal(outsider.error.code, 'CONVERSATION_NOT_FOUND');
    assert.deepEqual(await summary(currentDate, a), { summary: null });
    assert.equal(modelInputs.length, 0);
    modelReply = async () => match;
    const replies = await Promise.all([summary(noteDate, a), summary(noteDate, b)]);
    assert.deepEqual(replies, [{ summary: match }, { summary: match }]);
    assert.equal(modelInputs.length, 1);
    const [first, second] = modelInputs[0];
    assert.deepEqual(first.includes(curryA.content) ? first : second, [curryA.content, '席を立って、また座った']);
    assert.deepEqual(first.includes(curryB.content) ? first : second, [curryB.content]);
    assert.equal((await card(noteDate, b)).summary, match);
    assert.deepEqual(await summary(noteDate, b), { summary: match });
    assert.equal(modelInputs.length, 1);
  });

  await context.test('deleting an original hides its cached summary and a no-common-point result leaves the originals', async () => {
    const previous = await card(noteDate);
    assert(previous.summaryVersion);
    await request(`/v1/letters/${curryA.id}`, 'DELETE', a, undefined, 204);
    const remaining = await card(noteDate, b);
    assert.deepEqual(remaining.theirs, ['席を立って、また座った']);
    assert.deepEqual(remaining.mine, [curryB.content]);
    assert.equal(remaining.summary ?? null, null);
    assert(remaining.summaryVersion && remaining.summaryVersion !== previous.summaryVersion);
    const stale = await request(`${summaryPath(noteDate)}?version=${previous.summaryVersion}`, 'GET', b);
    assert.deepEqual(stale, { summary: null });
    assert.equal(modelInputs.length, 1);
    modelReply = async () => null;
    assert.deepEqual(await summary(noteDate, b), { summary: null });
    assert.deepEqual(await summary(noteDate, a), { summary: null });
    assert.equal(modelInputs.length, 2);
    assert.deepEqual(modelInputs[1].flat().sort(), [curryB.content, '席を立って、また座った'].sort());
  });

  async function anotherEncounter(daysLater: number) {
    now = new Date(noteDay + daysLater * 86_400_000);
    const date = now.toISOString().slice(0, 10);
    const [visitA, visitB] = await Promise.all([checkIn(a, library), checkIn(b, library)]);
    const first = await postLetter(a, library, '限定のカレーを食べた');
    now = new Date(now.getTime() + 60_000);
    const second = await postLetter(b, library, '限定カレーがおいしい');
    now = new Date(now.getTime() + 300_000);
    await Promise.all([checkOut(a, visitA.id), checkOut(b, visitB.id)]);
    return { date, first, second };
  }

  await context.test('168-hour boundary hides each original and its derived text for both people', async () => {
    const { date, first, second } = await anotherEncounter(1);
    modelReply = async () => '二人とも限定のカレーを食べています。';
    now = new Date(Date.parse(first.createdAt) + LETTER_LIFETIME_MS - 1);
    assert.equal((await card(date)).expiresAt, first.expiresAt);
    assert((await summary(date, b)).summary);
    assert.equal((await card(date)).summary, (await card(date, b)).summary);
    const calls = modelInputs.length;
    now = new Date(first.expiresAt);
    for (const viewer of [a, b]) {
      const row = await card(date, viewer);
      assert.deepEqual([...row.mine, ...row.theirs], [second.content]);
      assert.equal(row.summary ?? null, null);
      assert.equal(row.expiresAt, second.expiresAt);
      assert.deepEqual(await summary(date, viewer), { summary: null });
    }
    now = new Date(second.expiresAt);
    const expired = await card(date);
    assert.deepEqual([...expired.mine, ...expired.theirs], []);
    assert.equal(expired.expiresAt ?? null, null);
    assert.equal(modelInputs.length, calls);
  });

  await context.test('a provider timeout keeps both original letters available', async () => {
    const { date, first, second } = await anotherEncounter(9);
    modelReply = async () => { throw new DOMException('synthetic deadline', 'TimeoutError'); };
    const calls = modelInputs.length;
    assert.deepEqual(await summary(date, a), { summary: null });
    assert.equal(modelInputs.length, calls + 1);
    const row = await card(date, b);
    assert.deepEqual(row.mine, [second.content]);
    assert.deepEqual(row.theirs, [first.content]);
    assert.equal(row.summary ?? null, null);
  });

  await context.test('deletion while generation is running prevents a stale summary reaching either participant', async () => {
    const { date, first } = await anotherEncounter(10);
    let markStarted!: () => void;
    const started = new Promise<void>(resolve => { markStarted = resolve; });
    let finish!: (value: string) => void;
    const delayed = new Promise<string>(resolve => { finish = resolve; });
    modelReply = () => { markStarted(); return delayed; };
    const pending = summary(date, b);
    const deadline = setTimeout(() => finish('期限までに削除できなかった'), 5_000);
    try {
      await Promise.race([started, pending.then(() => assert.fail('summary finished before calling the provider'))]);
      await request(`/v1/letters/${first.id}`, 'DELETE', a, undefined, 204);
    } finally {
      clearTimeout(deadline);
      finish('削除済みの手紙から生成した文');
    }
    assert.deepEqual(await pending, { summary: null });
    assert.equal((await card(date, a)).summary ?? null, null);
    assert.deepEqual(await summary(date, a), { summary: null });
  });
});

test('DeepSeek adapter sends only the two original text arrays and validates the response', async () => {
  assert.equal(createDeepSeekSummarizer(undefined), undefined);
  assert.equal(createDeepSeekSummarizer('   '), undefined);
  const first = ['本棚で同じ図鑑を見つけた'];
  const second = ['図書館で鳥の図鑑を読んだ'];
  const common = '二人とも図鑑について書いています。';
  let content = JSON.stringify({ summary: common });
  let finishReason = 'stop';
  let status = 200;
  const generate = createDeepSeekSummarizer('synthetic-key', async (input, init) => {
    assert.equal(new URL(String(input)).origin, 'https://api.deepseek.com');
    assert(init?.signal instanceof AbortSignal);
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer synthetic-key');
    const payload = JSON.parse(String(init.body));
    const userMessages = payload.messages.filter((message: { role: string }) => message.role === 'user');
    assert.equal(userMessages.length, 1);
    assert.deepEqual(JSON.parse(userMessages[0].content), { first, second });
    return Response.json({ choices: [{ finish_reason: finishReason, message: { content } }] }, { status });
  });
  assert(generate);
  assert.equal(await generate(first, second), common);
  content = JSON.stringify({ summary: null });
  assert.equal(await generate(first, second), null);
  for (const invalid of ['broken JSON', '{}', JSON.stringify({ summary: '長'.repeat(81) })]) {
    content = invalid;
    await assert.rejects(generate(first, second));
  }
  content = JSON.stringify({ summary: common });
  finishReason = 'length';
  await assert.rejects(generate(first, second));
  status = 503;
  await assert.rejects(generate(first, second));
});

test('female-led visibility, withdrawal, policy changes and optional dating intention', async context => {
  const url = process.env.ENISHI_TEST_DATABASE_URL;
  const db = url ? openPostgresDatabase(url) : await openLocalDatabase('memory://');
  if (url) await initializeLocalDatabase(db);
  const users: string[] = [];
  const server = createApp({ db, supabaseAuth: { verify: async token => {
    assert(users.includes(token));
    return token;
  } } }).listen(0, '127.0.0.1');
  context.after(async () => {
    await new Promise<void>(done => server.close(() => done()));
    await db.query('delete from public.enishi_profiles where user_id = any($1::uuid[])', [users]);
    await db.close();
  });
  await new Promise<void>(done => server.once('listening', done));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/v1`;
  async function req(user: string, path: string, method = 'GET', body?: object, expected = 200): Promise<any> {
    const response = await fetch(`${baseUrl}${path}`, {
      method, headers: { Authorization: `Bearer ${user}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = response.status === 204 ? null : await response.json();
    assert.equal(response.status, expected, JSON.stringify(result));
    return result;
  }
  async function person(gender: 'male' | 'female' | null) {
    const id = randomUUID(); users.push(id);
    await req(id, '/me', 'PUT', { nickname: 'テスト利用者', bio: '', gender });
    return id;
  }
  async function qualify(a: string, b: string, count = 3) {
    await db.query(`insert into public.enishi_encounters(user_a, user_b, place_id, local_date)
      select least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'kit-library', date '2040-01-01' + n
      from generate_series(1, $3::int) n on conflict do nothing`, [a, b, count]);
  }
  const f = await person('female'); const m = await person('male'); const outsider = await person(null);
  const consent = (a: string, b: string, status = 200) => req(a, `/candidates/${b}/consent`, 'PUT', undefined, status);
  const withdraw = (a: string, b: string, status = 204) => req(a, `/candidates/${b}/consent`, 'DELETE', undefined, status);
  const save = (user: string, settings: object) => req(user, '/me', 'PUT', { nickname: 'テスト利用者', bio: '', ...settings });
  await save(f, { oppositeGenderOnly: true });
  await qualify(f, m, 2);
  assert.deepEqual(await req(f, '/candidates'), []);
  await consent(f, m, 404);
  await qualify(f, m);
  assert.equal((await req(f, '/candidates')).length, 1);
  assert.deepEqual(await req(m, '/candidates'), []);
  await req(m, `/candidates/${f}`, 'GET', undefined, 404);
  await consent(m, f, 404);
  await consent(outsider, f, 404);
  await withdraw(outsider, m, 404);
  for (const invalid of [0, 5, 1.5, '2', true]) {
    await req(f, '/me', 'PUT', { nickname: 'テスト', bio: '', datingIntentionLevel: invalid }, 400);
  }
  for (const level of [1, 2, 3, 4, null]) {
    assert.equal((await save(f, { datingIntentionLevel: level })).profile.datingIntentionLevel, level);
  }
  await save(f, { datingIntentionLevel: 3 });
  await save(f, {}); // Old clients omit new settings: do not reset them.
  assert.equal((await req(f, '/me')).profile.datingIntentionLevel, 3);
  assert.equal((await req(f, '/me')).profile.femaleLedMatching, true);
  assert.deepEqual(await consent(f, m), { conversationId: null });
  const visible = await req(m, `/candidates/${f}`);
  assert.equal(visible.profile.datingIntentionLevel, 3);
  assert.equal('femaleLedMatching' in visible.profile, false);
  assert.equal('gender' in visible.profile, false);
  assert.deepEqual(await req(m, '/conversations'), []);
  await req(m, `/conversations/${randomUUID()}/messages`, 'POST', { id: randomUUID(), body: '未成立' }, 404);
  await withdraw(m, f, 404);
  await withdraw(f, m);
  assert.deepEqual(await req(m, '/candidates'), []);
  await consent(m, f, 404);
  await save(f, { femaleLedMatching: false });
  assert.equal((await req(m, '/candidates')).length, 1);
  await consent(m, f);
  await save(f, { femaleLedMatching: true });
  assert.deepEqual(await req(m, '/candidates'), []);
  assert.deepEqual(await consent(f, m), { conversationId: null }); // Old male consent was cleared.
  const match = await consent(m, f);
  assert(match.conversationId);
  await withdraw(f, m, 404);
  await save(f, { femaleLedMatching: false, gender: null });
  await save(f, { femaleLedMatching: true, gender: 'female', oppositeGenderOnly: true });
  assert.equal((await req(m, '/candidates'))[0].conversationId, match.conversationId);
  await req(m, `/conversations/${match.conversationId}/messages`, 'POST', { id: randomUUID(), body: '成立後' }, 201);
  assert.equal((await req(m, '/conversations'))[0].profile.datingIntentionLevel, 3);
  // Same genders and unset genders keep the existing symmetric behavior.
  for (const genders of [['female', 'female'], ['male', 'male'], ['female', null], [null, 'male']] as const) {
    const a = await person(genders[0]); const b = await person(genders[1]);
    await qualify(a, b);
    assert.equal((await req(a, '/candidates')).length, 1);
    assert.equal((await req(b, '/candidates')).length, 1);
    await consent(a, b);
    assert((await consent(b, a)).conversationId);
  }
  // Both preferences apply, including unknown/other genders. Established chats survive.
  for (const ga of ['male', 'female', 'other', 'undisclosed', null] as const) {
    for (const gb of ['male', 'female', 'other', 'undisclosed', null] as const) {
      const a = await person(null); const b = await person(null);
      await save(a, { gender: ga, femaleLedMatching: false });
      await save(b, { gender: gb, femaleLedMatching: false });
      await qualify(a, b);
      for (const oa of [false, true]) for (const ob of [false, true]) {
        const validA = ga === 'male' || ga === 'female';
        const validB = gb === 'male' || gb === 'female';
        if (oa && !validA || ob && !validB) continue;
        await save(a, { oppositeGenderOnly: oa }); await save(b, { oppositeGenderOnly: ob });
        const eligible = !oa && !ob || validA && validB && ga !== gb;
        assert.equal((await req(a, '/candidates')).length, eligible ? 1 : 0);
        assert.equal((await req(b, '/candidates')).length, eligible ? 1 : 0);
        if (!eligible) { await consent(a, b, 404); await consent(b, a, 404); }
      }
    }
  }
  for (const gender of [null, 'other', 'undisclosed']) {
    await req(outsider, '/me', 'PUT', { nickname: '検証', bio: '', gender, oppositeGenderOnly: true }, 400);
  }
  await save(f, { oppositeGenderOnly: false });
  assert.equal('datingIntentionLevel' in (await req(m, `/candidates/${f}`)).profile, false);
  assert.equal('datingIntentionLevel' in (await req(m, '/conversations'))[0].profile, false);
  assert.equal((await req(f, '/me')).profile.datingIntentionLevel, 3);
  await req(f, '/me', 'PUT', { nickname: '検証', bio: '', datingIntentionLevel: 4 }, 400);
  await save(f, { oppositeGenderOnly: true });
  assert.equal((await req(m, `/candidates/${f}`)).profile.datingIntentionLevel, 3);
  assert.equal((await save(f, { gender: 'other' })).profile.oppositeGenderOnly, false);
  assert.equal((await req(m, '/conversations'))[0].id, match.conversationId);
  // Exercise both UUID orders and races; the DB must serialize the policy decision and write.
  for (let n = 0; n < 6; n++) {
    const a = await person('female'); const b = await person('male');
    await save(a, { oppositeGenderOnly: true });
    await qualify(a, b); await consent(a, b);
    const responses: Response[] = await Promise.all([
      fetch(`${baseUrl}/candidates/${b}/consent`, { method: 'DELETE', headers: { Authorization: `Bearer ${a}` } }),
      fetch(`${baseUrl}/candidates/${a}/consent`, { method: 'PUT', headers: { Authorization: `Bearer ${b}` } }),
    ]);
    const statuses = responses.map(response => response.status);
    assert(statuses[0] === 204 && statuses[1] === 404 || statuses[0] === 404 && statuses[1] === 200);
    const chats = await req(a, '/conversations');
    assert.equal(chats.length, statuses[1] === 200 ? 1 : 0);
    const [row] = await db.query<{ user_a_agreed: boolean; user_b_agreed: boolean }>(`
      select user_a_agreed, user_b_agreed from public.enishi_consents
      where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)`, [a, b]);
    assert.equal(row.user_a_agreed, chats.length === 1);
    assert.equal(row.user_b_agreed, chats.length === 1);
  }
  // Changing policy and agreeing concurrently must either preserve an established
  // conversation or require fresh consent under the new policy.
  for (let n = 0; n < 4; n++) {
    const a = await person('female'); const b = await person('male');
    await save(a, { oppositeGenderOnly: true });
    await qualify(a, b); await consent(a, b);
    const responses = await Promise.all([
      fetch(`${baseUrl}/me`, { method: 'PUT', headers: { Authorization: `Bearer ${a}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: '検証', bio: '', gender: 'male' }) }),
      fetch(`${baseUrl}/candidates/${a}/consent`, { method: 'PUT', headers: { Authorization: `Bearer ${b}` } }),
    ]);
    assert.equal(responses[0].status, 200);
    assert([200, 404].includes(responses[1].status));
    assert.equal((await req(a, '/conversations')).length, responses[1].status === 200 ? 1 : 0);
    if (responses[1].status === 404) {
      await save(a, { gender: 'female' });
      await consent(b, a, 404);
      assert.deepEqual(await consent(a, b), { conversationId: null });
    }
  }
  for (const value of [0, 5]) await assert.rejects(db.query(
    'update public.enishi_profiles set dating_intention_level = $1 where user_id = $2', [value, f]));
  await assert.rejects(db.query('update public.enishi_profiles set gender = $1 where user_id = $2', ['invalid', f]));
  await assert.rejects(db.query('update public.enishi_profiles set opposite_gender_only = true where user_id = $1', [f]));
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['enishi_profiles', 'enishi_encounters', 'enishi_consents']) {
      await assert.rejects(db.transaction(async tx => {
        await tx.query(`set local role ${role}`);
        await tx.query(`select * from public.${table}`);
      }), /permission denied/);
      await assert.rejects(db.transaction(async tx => {
        await tx.query(`set local role ${role}`);
        await tx.query(`delete from public.${table}`);
      }), /permission denied/);
    }
  }
});

test('matching preferences migration preserves legacy profiles, consent and established chats', async (context) => {
  const db = await openLocalDatabase('memory://');
  context.after(() => db.close());
  // Reconstruct the schema immediately before the additive migration in an isolated DB.
  await db.exec(`alter table public.enishi_profiles drop column gender,
    drop column female_led_matching, drop column dating_intention_level, drop column opposite_gender_only`);
  const users = [randomUUID(), randomUUID()].sort();
  await db.query(`insert into public.enishi_profiles(user_id, nickname, bio)
    values ($1, '既存A', '自己紹介A'), ($2, '既存B', '自己紹介B')`, users);
  await db.query(`insert into public.enishi_consents(user_a, user_b, user_a_agreed, user_b_agreed)
    values ($1, $2, true, true)`, users);
  const [chat] = await db.query<{ id: string }>(`insert into public.enishi_conversations(user_a, user_b)
    values ($1, $2) returning id`, users);
  await initializeLocalDatabase(db);
  await initializeLocalDatabase(db); // Restarting must not reapply or erase settings.
  assert.deepEqual(await db.query(`select nickname, bio, gender, female_led_matching, dating_intention_level
    from public.enishi_profiles order by user_id`), [
    { nickname: '既存A', bio: '自己紹介A', gender: null, female_led_matching: true, dating_intention_level: null },
    { nickname: '既存B', bio: '自己紹介B', gender: null, female_led_matching: true, dating_intention_level: null },
  ]);
  assert.deepEqual(await db.query('select id from public.enishi_conversations'), [chat]);
  assert.deepEqual(await db.query('select user_a_agreed, user_b_agreed from public.enishi_consents'),
    [{ user_a_agreed: true, user_b_agreed: true }]);
});

test('dating intention labels include the exact hearts and explanation', () => {
  assert.deepEqual([null, 1, 2, 3, 4].map(datingIntentionText), [
    '未設定',
    '♥♡♡♡ いい人がいれば付き合いたい',
    '♥♥♡♡ ゆっくり恋人を探したい',
    '♥♥♥♡ できれば早く恋人を作りたい',
    '♥♥♥♥ 今すぐにでも恋人が欲しい',
  ]);
});

test('Supabase verification preserves a temporary rate limit', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'Try again later' }, { status: 429 }));
  const auth = createSupabaseAuth('http://localhost:54321', 'test-key');
  await assert.rejects(auth.verify('test-token'), { status: 429, code: 'RATE_LIMIT' });
});

test('local accounts, sessions, profiles and registered places survive reopening the database', async () => {
  const parent = resolve('.data', `test-${randomUUID()}`);
  const directory = resolve(parent, 'postgres');
  const place = createPlaceInput.parse({
    id: randomUUID(), name: '展示広場', description: '屋外', kind: 'gate', latitude: 35, longitude: 135, radiusMeters: 20,
  });
  let db: Database | undefined;
  try {
    db = await openLocalDatabase(directory);
    const account = await createLocalAuth(db).signUp({ email: 'persistent@example.test', password: 'Local-only-2026' });
    await db.query('insert into public.enishi_profiles (user_id, nickname, bio) values ($1, $2, $3)', [account.userId, '継続', '']);
    await db.query(`update public.enishi_profiles set gender = 'female', opposite_gender_only = true, female_led_matching = false,
      dating_intention_level = 4 where user_id = $1`, [account.userId]);
    const visits = createVisits(db, () => new Date());
    await visits.createPlace(place);
    const active = await visits.checkIn(account.userId, {
      id: randomUUID(), placeId: place.id, latitude: place.latitude, longitude: place.longitude,
    });
    // Simulate an existing database from before the place avatar index.
    await db.exec('drop index public.enishi_visits_user_checkin');

    // Reopen each previously shipped radius schema, including databases predating a fixed radius.
    for (const migration of [
      null,
      '20261128000000_checkin_radius.sql',
      '20261128120000_wider_checkin_radius.sql',
      '20261128173000_checkin_radius_50.sql',
    ]) {
      await db.exec(`alter table public.enishi_places drop constraint enishi_places_checkin_radius_75;
        alter table public.enishi_places alter column radius_meters set default 100;
        update public.enishi_places set radius_meters = 100;`);
      if (migration) {
        await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), 'utf8'));
      }
      await db.close();
      db = undefined;
      db = await openLocalDatabase(directory);
      const reopened = createVisits(db, () => new Date());
      const places = await reopened.places();
      assert(places.every(p => p.radiusMeters === 75));
      assert.deepEqual(places.find(p => p.id === place.id), place);
      assert.deepEqual(await reopened.active(account.userId), active);
    }
    assert.equal(await createLocalAuth(db).verify(account.accessToken), account.userId);
    assert.deepEqual(await db.query("select to_regclass('public.enishi_visits_user_checkin') is not null as installed"), [{ installed: true }]);
    assert.deepEqual(await db.query('select nickname from public.enishi_profiles where user_id = $1', [account.userId]), [{ nickname: '継続' }]);
    assert.deepEqual(await db.query(`select gender, opposite_gender_only, female_led_matching, dating_intention_level
      from public.enishi_profiles where user_id = $1`, [account.userId]),
    [{ gender: 'female', opposite_gender_only: true, female_led_matching: false, dating_intention_level: 4 }]);
    const [constraints] = await db.query<{ names: string[] }>(`select array_agg(conname order by conname) as names
      from pg_constraint where conrelid = 'public.enishi_places'::regclass and conname like 'enishi_places_checkin_radius%'`);
    assert.deepEqual(constraints.names, ['enishi_places_checkin_radius_75']);
    const [row] = await db.query<{ radius_meters: number }>(`insert into public.enishi_places
      (id, name, description, kind, latitude, longitude) values ($1, '新規', '', 'culture', 35, 135)
      returning radius_meters`, [randomUUID()]);
    assert.equal(row.radius_meters, 75);
    await assert.rejects(db.query('update public.enishi_places set radius_meters = 50 where id = $1', [place.id]),
      { code: '23514' });
    await initializeLocalDatabase(db);
  } finally {
    await db?.close();
    await rm(parent, { recursive: true, force: true });
  }
});
