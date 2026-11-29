/**
 * L3 — GEB
 * Input: 専用 PostgreSQL とプロフィールを初めて保存する旧クライアントの要求。
 * Output: 競合しても未指定のマッチング設定を保持することを検証する。
 * Pos: [L2](L2.md) プロフィール作成時の実ロック競合の回帰テスト。
 * Effects/Dependencies: テスト用の行と HTTP サーバーを作り、終了時に片付ける。
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from './app';
import { initializeLocalDatabase, openPostgresDatabase } from './db';

const databaseUrl = process.env.ENISHI_TEST_DATABASE_URL;

test('concurrent first profile saves preserve preferences omitted by a legacy client', {
  skip: !databaseUrl && 'requires an isolated PostgreSQL database for concurrent transactions',
}, async context => {
  assert(databaseUrl);
  const db = openPostgresDatabase(databaseUrl);
  const userId = randomUUID();
  let server: Server | undefined;
  context.after(async () => {
    try {
      const listener = server;
      if (listener) {
        await new Promise<void>(resolve => listener.close(() => resolve()));
        await db.query('delete from public.enishi_profiles where user_id = $1', [userId]);
      }
    } finally {
      await db.close();
    }
  });
  await initializeLocalDatabase(db);
  server = createApp({ db, supabaseAuth: { verify: async () => userId } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  const endpoint = `http://127.0.0.1:${address.port}/v1/me`;
  const headers = { Authorization: 'Bearer test', 'Content-Type': 'application/json' };

  // The newer client has written its preferences, but its transaction has not committed yet.
  const { legacySave } = await db.transaction(async transaction => {
    await transaction.query(`insert into public.enishi_profiles
      (user_id, nickname, bio, gender, opposite_gender_only, female_led_matching, dating_intention_level)
      values ($1, '新規', '', 'female', true, false, 3)`, [userId]);
    const [{ pid }] = await transaction.query<{ pid: number }>('select pg_backend_pid() as pid');
    const legacySave = fetch(endpoint, {
      method: 'PUT', headers, body: JSON.stringify({ nickname: '旧端末', bio: '変更' }),
    });
    // Commit only once PostgreSQL confirms the second writer is waiting on this transaction.
    const deadline = Date.now() + 5_000;
    for (;;) {
      const [waiter] = await db.query(`select 1 from pg_stat_activity
        where $1::integer = any(pg_blocking_pids(pid))`, [pid]);
      if (waiter) break;
      assert(Date.now() < deadline, 'legacy profile save did not reach the conflicting write');
      await delay(20);
    }
    return { legacySave };
  });
  const saved = await legacySave;
  assert.equal(saved.status, 200);
  const expected = { nickname: '旧端末', bio: '変更', gender: 'female', oppositeGenderOnly: true,
    femaleLedMatching: false, datingIntentionLevel: 3, frequentPlaceKind: null };
  assert.deepEqual((await saved.json()).profile, expected);
  const persisted = await fetch(endpoint, { headers });
  assert.equal(persisted.status, 200);
  assert.deepEqual((await persisted.json()).profile, expected);
});
