/**
 * L3 — GEB
 * Input: 制御した時計と架空の滞在・ユーザー。
 * Output: 集計境界、段階公開、ブロックの検証結果。
 * Pos: [L2](L2.md) プロフィール公開の回帰テスト。
 * Effects/Dependencies: メモリー DB と HTTP サーバーを開閉する。
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { readSummary, summarizeVisits, type SummaryVisit } from './disclosure';
import { openLocalDatabase } from './db';
import { createApp } from './app';
import type { Candidate, Me } from '../shared/contracts';

const now = new Date('2026-11-28T12:00:00+09:00');
function visit(start: string, end: string | null, overrides: Partial<SummaryVisit> = {}): SummaryVisit {
  return { placeId: 'a', name: '図書館', kind: 'culture', start, end, discarded: false, ...overrides };
}
test('30 minute slots, adjacent ties, separated ties, unique days and all frequent spots', () => {
  const rows: SummaryVisit[] = [];
  for (const day of ['02', '09', '16']) {
    rows.push(visit(`2026-11-${day}T10:15:00+09:00`, `2026-11-${day}T10:45:00+09:00`));
    rows.push(visit(`2026-11-${day}T10:15:00+09:00`, `2026-11-${day}T10:45:00+09:00`));
    rows.push(visit(`2026-11-${day}T14:00:00+09:00`, `2026-11-${day}T14:15:00+09:00`, { placeId: 'b', name: '食堂', kind: 'dining' }));
    rows.push(visit(`2026-11-${day}T15:00:00+09:00`, `2026-11-${day}T15:14:59+09:00`));
  }
  const summary = summarizeVisits(rows, now);
  assert.deepEqual(summary.spots, [{ name: '図書館', count: 9 }, { name: '食堂', count: 3 }]);
  assert.deepEqual(summary.timeRanges, ['10:00–11:00', '14:00–14:30']);
  assert.deepEqual(summary.weekdays, [1]);
  assert.deepEqual(summary.categories, ['culture', 'dining']);
  assert.deepEqual(summary.periods, ['午前', '午後']);
});
test('invalid, old, future, unfinished stays and insufficient evidence are excluded', () => {
  const rows = [
    visit('2026-10-01T00:00:00Z', '2026-10-01T01:00:00Z'),
    visit('2026-11-01T00:00:00Z', null),
    visit('2026-11-01T00:00:00Z', '2026-11-01T07:00:01Z'),
    visit('2026-11-29T00:00:00Z', '2026-11-29T01:00:00Z'),
    visit('2026-11-01T00:00:00Z', '2026-11-01T01:00:00Z', { discarded: true }),
    visit('2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z'),
    visit('invalid', 'invalid'),
  ];
  assert.deepEqual(summarizeVisits(rows, now), { spots: [], timeRanges: [], weekdays: [], categories: [], periods: [] });
  assert.deepEqual(summarizeVisits([visit('2026-11-01T00:00:00Z', '2026-11-01T01:00:00Z')], now).timeRanges, []);
});
test('Japan midnight splits days, weekday ties and non-wrapping time ranges', () => {
  const rows = ['02', '09', '16'].map(day => visit(`2026-11-${day}T23:30:00+09:00`, `2026-11-${String(Number(day) + 1).padStart(2, '0')}T00:30:00+09:00`));
  const summary = summarizeVisits(rows, now);
  assert.deepEqual(summary.weekdays, [1, 2]);
  assert.deepEqual(summary.timeRanges, ['00:00–00:30', '23:30–24:00']);
});
test('database summary excludes unfinished, discarded, overlong, zero-length and old stays', async context => {
  const db = await openLocalDatabase('memory://');
  context.after(() => db.close());
  const user = randomUUID();
  await db.query("insert into public.enishi_profiles values ($1, '集計テスト', '', default, default)", [user]);
  async function insert(start: string, end: string | null, discarded = false) {
    await db.query(`insert into public.enishi_visits
      (id, user_id, place_id, checked_in_at, checked_out_at, discarded)
      values ($1,$2,'kit-library',$3,$4,$5)`, [randomUUID(), user, start, end, discarded]);
  }
  for (const day of ['02', '09', '16']) {
    await insert(`2026-11-${day}T10:00:00+09:00`, `2026-11-${day}T11:00:00+09:00`);
  }
  const expected = await readSummary(db, user, now);
  assert.deepEqual(expected.spots, [{ name: '附属図書館', count: 3 }]);
  for (const day of ['03', '10', '17']) {
    await insert(`2026-11-${day}T12:00:00+09:00`, `2026-11-${day}T13:00:00+09:00`, true);
    await insert(`2026-11-${day}T12:00:00+09:00`, `2026-11-${day}T18:00:01+09:00`);
    await insert(`2026-11-${day}T12:00:00+09:00`, `2026-11-${day}T12:00:00+09:00`);
    await insert(`2026-10-${day}T12:00:00+09:00`, `2026-10-${day}T13:00:00+09:00`);
  }
  await insert('2026-11-28T11:00:00+09:00', null);
  await insert('2026-11-29T12:00:00+09:00', '2026-11-29T13:00:00+09:00');
  assert.deepEqual(await readSummary(db, user, now), expected);
});
test('rolling 30-day boundary clips time and does not count an older check-in', () => {
  const boundaryNow = new Date('2026-11-28T10:20:00+09:00');
  const rows = [
    visit('2026-10-29T10:00:00+09:00', '2026-10-29T11:00:00+09:00'),
    visit('2026-11-05T10:00:00+09:00', '2026-11-05T11:00:00+09:00'),
    visit('2026-11-12T10:00:00+09:00', '2026-11-12T11:00:00+09:00'),
  ];
  const summary = summarizeVisits(rows, boundaryNow);
  assert.deepEqual(summary.spots, []);
  assert.deepEqual(summary.timeRanges, ['10:30–11:00']);
  assert.deepEqual(summary.weekdays, [4]);
});
test('HTTP staged privacy, settings, anonymous identity, mutual consent and blocks', async context => {
  const db = await openLocalDatabase('memory://');
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  const app = createApp({ db, clock: () => now, supabaseAuth: { verify: async token => token } });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  context.after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); await db.close(); });
  const address = server.address(); assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}/v1`;
  async function request<T>(user: string, path: string, method = 'GET', body?: object, status = 200): Promise<T> {
    const response = await fetch(`${base}${path}`, {
      method, headers: { Authorization: `Bearer ${user}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, JSON.stringify(data)); return data as T;
  }
  const off = { habits: false, nickname: false, bio: false, details: false };
  for (const user of [a, b, c]) {
    const me = await request<Me>(user, '/me', 'PUT', { nickname: `秘密${user.slice(0, 4)}`, bio: '非公開の自己紹介' });
    assert.deepEqual(me.profile?.disclosure, off);
  }
  const editor = randomUUID();
  const profile = { nickname: '設定テスト', bio: '' };
  const created = await request<Me>(editor, '/me', 'PUT', { ...profile, disclosure: { details: true } });
  assert.deepEqual(created.profile?.disclosure, { ...off, details: true });
  // One device revokes detailed sharing while another edits a different switch.
  await Promise.all([
    request(editor, '/me', 'PUT', { ...profile, disclosure: { details: false } }),
    request(editor, '/me', 'PUT', { ...profile, disclosure: { habits: true } }),
  ]);
  // A text-only save from an already open screen and a legacy APK retry preserve both edits.
  const edited = { ...profile, bio: '更新済み' };
  for (const input of [{ ...edited, disclosure: {} }, edited]) {
    const saved = await request<Me>(editor, '/me', 'PUT', input);
    assert.deepEqual(saved.profile, { ...edited, disclosure: { ...off, habits: true } });
  }
  async function encounter(left: string, right: string, day: number) {
    await db.query(`insert into public.enishi_encounters values (least($1::uuid,$2::uuid), greatest($1::uuid,$2::uuid), 'kit-library', $3)`, [left, right, `2026-11-${day}`]);
  }
  const list = (user: string) => request<Candidate[]>(user, '/candidates?staged=1');
  await encounter(a, b, 10); await encounter(c, b, 10);
  assert.deepEqual(await request(a, '/candidates'), []);
  let candidate = (await list(a))[0]; const alias = candidate.personId;
  assert.notEqual(alias, b); assert.notEqual(alias, (await list(c))[0].personId);
  assert.equal(candidate.stage, 1); assert.equal(candidate.remainingEncounters, 1);
  assert.equal(candidate.profile.bio, ''); assert(!JSON.stringify(candidate).includes('秘密'));
  assert(!('habits' in candidate)); assert(!('details' in candidate));
  await request(a, `/candidates/${alias}/consent`, 'PUT', undefined, 404);
  await encounter(a, b, 11);
  assert.deepEqual(await request(a, '/candidates'), []);
  assert(!('habits' in (await list(a))[0]));
  await request(b, '/me', 'PUT', { nickname: '公開名', bio: '公開紹介', disclosure: { habits: true, nickname: true, bio: true, details: true } });
  candidate = (await list(a))[0];
  assert.equal(candidate.personId, alias); assert.equal(candidate.stage, 2);
  assert.deepEqual(candidate.habits, { categories: [], periods: [] });
  assert(!('details' in candidate)); assert(!JSON.stringify(candidate).includes('公開名'));
  for (const day of ['02', '09', '16']) {
    await db.query(`insert into public.enishi_visits (id,user_id,place_id,checked_in_at,checked_out_at)
      values ($1,$2,'kit-library',$3,$4)`, [randomUUID(), b, `2026-11-${day}T10:00:00+09:00`, `2026-11-${day}T11:00:00+09:00`]);
  }
  candidate = (await list(a))[0];
  assert.deepEqual(candidate.habits, { categories: ['culture'], periods: ['午前'] });
  assert(!JSON.stringify(candidate).includes('附属図書館'));
  assert(!JSON.stringify(candidate).includes('10:00'));
  await request(a, `/candidates/${alias}/consent`, 'PUT', undefined, 404);
  await encounter(a, b, 12);
  candidate = (await list(a))[0];
  assert.deepEqual(candidate.profile, { nickname: '公開名', bio: '公開紹介' });
  assert(candidate.canMatch); assert.equal(candidate.remainingEncounters, 0);
  await request(a, `/candidates/${alias}/consent`, 'PUT');
  assert(!('details' in (await list(a))[0]));
  const reverse = (await list(b)).find(row => row.encounterCount === 3)!;
  const legacy = await request<Candidate[]>(b, '/candidates');
  assert.deepEqual(legacy.map(row => row.personId), [reverse.personId]);
  const match = await request<{ conversationId: string }>(b, `/candidates/${legacy[0].personId}/consent`, 'PUT');
  assert.deepEqual((await list(a))[0].details, { spots: [{ name: '附属図書館', count: 3 }], timeRanges: ['10:00–11:00'], weekdays: [1] });
  // Even with every permission enabled and mutual consent, an active stay
  // must not change the public response or expose any individual visit.
  const beforeActiveStay = await list(a);
  const activeVisitId = randomUUID();
  await db.query(`insert into public.enishi_visits (id,user_id,place_id,checked_in_at)
    values ($1,$2,'kit-dining',$3)`, [activeVisitId, b, '2026-11-28T11:00:00+09:00']);
  assert.deepEqual(await list(a), beforeActiveStay);
  assert.equal(await request(a, `/visits/active?userId=${b}`), null);
  await request(a, `/visits/${activeVisitId}`, 'GET', undefined, 404);
  const publicCandidate = (await list(a))[0];
  assert.deepEqual(Object.keys(publicCandidate).sort(), [
    'personId', 'encounterCount', 'stage', 'remainingEncounters', 'canMatch',
    'profile', 'myConsent', 'conversationId', 'habits', 'details',
  ].sort());
  assert.deepEqual(Object.keys(publicCandidate.details!).sort(), ['spots', 'timeRanges', 'weekdays']);
  assert.deepEqual(Object.keys(publicCandidate.details!.spots[0]).sort(), ['count', 'name']);
  assert(!JSON.stringify(publicCandidate).includes(activeVisitId));
  assert(!JSON.stringify(publicCandidate).includes('2026-11-'));
  await request(b, '/me', 'PUT', { nickname: '公開名', bio: '公開紹介', disclosure: off });
  assert(!('details' in (await list(a))[0]));
  assert(!JSON.stringify(await request(a, '/conversations')).includes('公開名'));
  await request(b, '/me', 'PUT', { nickname: '変更', bio: '' });
  assert.deepEqual((await request<Me>(b, '/me')).profile?.disclosure, off);
  await request(b, '/me', 'PUT', { nickname: '変更', bio: '', disclosure: { ...off, habits: 'true' } }, 400);
  await request(a, `/visits/${b}`, 'GET', undefined, 404);
  await request(a, `/candidates/${alias}/block`, 'PUT', undefined, 204);
  assert.deepEqual(await list(a), []);
  assert(!(await list(b)).some(row => row.personId === reverse.personId));
  assert.deepEqual(await request(a, '/conversations'), []);
  await request(a, `/candidates/${alias}/consent`, 'PUT', undefined, 404);
  await request(a, `/conversations/${match.conversationId}/messages`, 'GET', undefined, 404);
  await request(b, `/conversations/${match.conversationId}/messages`, 'POST', { id: randomUUID(), body: 'blocked' }, 404);
  await db.transaction(async sql => {
    await sql.query("select set_config('request.jwt.claim.sub', $1, true)", [a]);
    await sql.query('set local role authenticated');
    assert.deepEqual(await sql.query('select * from public.enishi_conversations'), []);
    assert.deepEqual(await sql.query('select * from public.enishi_messages'), []);
  });
  for (const table of ['enishi_profiles', 'enishi_visits', 'enishi_blocks']) {
    await assert.rejects(db.transaction(async sql => {
      await sql.query('set local role authenticated');
      await sql.query(`select * from public.${table}`);
    }), /permission denied/);
  }
});
