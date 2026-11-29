/**
 * L3 — GEB
 * Input: ローカル DB のディレクトリまたは PostgreSQL 接続文字列。
 * Output: クエリ、トランザクション、終了処理を持つ Database。
 * Pos: [L2](../supabase/L2.md) PGlite と PostgreSQL の接続・ローカル初期化。
 * Effects/Dependencies: SQL をファイルから読み、ローカルスキーマを準備する。PostgreSQL では接続プールを管理する。
 */
import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';

export interface Sql {
  query<T>(sql: string, parameters?: unknown[]): Promise<T[]>;
}

export interface Database extends Sql {
  transaction<T>(callback: (transaction: Sql) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

const migrationUrl = new URL('../supabase/migrations/20261122000000_enishi_mvp.sql', import.meta.url);
const visitReviewUrl = new URL('../supabase/migrations/20261124000000_visit_review.sql', import.meta.url);
const checkinRadiusUrl = new URL('../supabase/migrations/20261129113000_checkin_radius_75.sql', import.meta.url);
const localSchemaUrl = new URL('./local-auth.sql', import.meta.url);

export async function openLocalDatabase(directory: string): Promise<Database> {
  if (directory !== 'memory://') await mkdir(dirname(directory), { recursive: true });
  const postgres = await PGlite.create(directory);
  const db: Database = {
    async query<T>(sql: string, parameters?: unknown[]) {
      return (await postgres.query<T>(sql, parameters)).rows;
    },
    async transaction(callback) {
      return postgres.transaction((transaction) => callback({
        async query<T>(sql: string, parameters?: unknown[]) {
          return (await transaction.query<T>(sql, parameters)).rows;
        },
      }));
    },
    async exec(sql) {
      await postgres.exec(sql);
    },
    close: () => postgres.close(),
  };
  try {
    await initializeLocalDatabase(db);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export function openPostgresDatabase(connectionString: string): Database {
  const pool = new Pool({ connectionString, max: 8, connectionTimeoutMillis: 10_000 });
  pool.on('error', (error) => console.error('PostgreSQL idle connection', error.message));
  return {
    async query<T>(sql: string, parameters?: unknown[]) {
      return (await pool.query(sql, parameters)).rows as T[];
    },
    async transaction(callback) {
      const connection = await pool.connect();
      try {
        await connection.query('begin isolation level read committed');
        const result = await callback({
          async query<T>(sql: string, parameters?: unknown[]) {
            return (await connection.query(sql, parameters)).rows as T[];
          },
        });
        await connection.query('commit');
        return result;
      } catch (error) {
        await connection.query('rollback');
        throw error;
      } finally {
        connection.release();
      }
    },
    async exec(sql) {
      await pool.query(sql);
    },
    close: () => pool.end(),
  };
}

export async function initializeLocalDatabase(db: Database) {
  const [environment] = await db.query<{ has_supabase_auth: boolean }>(
    "select to_regclass('auth.users') is not null as has_supabase_auth",
  );
  if (environment.has_supabase_auth) {
    throw new Error('Local ENISHI auth requires a dedicated test or preview database');
  }
  await db.exec(await readFile(localSchemaUrl, 'utf8'));
  const [row] = await db.query<{ installed: boolean }>(
    "select to_regclass('public.enishi_profiles') is not null as installed",
  );
  if (!row.installed) {
    await db.exec(await readFile(migrationUrl, 'utf8'));
  }
  const [review] = await db.query<{ installed: boolean }>(`
    select exists (select from information_schema.columns where table_schema = 'public'
      and table_name = 'enishi_visits' and column_name = 'discarded') as installed
  `);
  if (!review.installed) await db.exec(await readFile(visitReviewUrl, 'utf8'));
  const [letters] = await db.query<{ installed: boolean }>(
    "select to_regclass('public.enishi_letters') is not null as installed",
  );
  if (!letters.installed) {
    await db.exec(await readFile(new URL('../supabase/migrations/20261127000000_letters.sql', import.meta.url), 'utf8'));
  }
  const [radius] = await db.query<{ installed: boolean }>(`select exists (
    select from pg_constraint where conrelid = 'public.enishi_places'::regclass
      and conname = 'enishi_places_checkin_radius_75') as installed`);
  if (!radius.installed) await db.exec(await readFile(checkinRadiusUrl, 'utf8'));
  const [preferences] = await db.query<{ installed: boolean }>(`
    select exists (select from information_schema.columns where table_schema = 'public'
      and table_name = 'enishi_profiles' and column_name = 'female_led_matching') as installed
  `);
  if (!preferences.installed) {
    await db.exec(await readFile(new URL('../supabase/migrations/20261129120000_matching_preferences.sql', import.meta.url), 'utf8'));
  }
  const [opposite] = await db.query<{ installed: boolean }>(`
    select exists (select from information_schema.columns where table_schema = 'public'
      and table_name = 'enishi_profiles' and column_name = 'opposite_gender_only') as installed
  `);
  if (!opposite.installed) {
    await db.exec(await readFile(new URL('../supabase/migrations/20261129120100_opposite_gender.sql', import.meta.url), 'utf8'));
  }
  const [frequentPlace] = await db.query<{ installed: boolean }>(
    "select to_regclass('public.enishi_visits_user_checkin') is not null as installed",
  );
  if (!frequentPlace.installed) {
    await db.exec(await readFile(new URL('../supabase/migrations/20261129121000_frequent_place_index.sql', import.meta.url), 'utf8'));
  }
  const [arSlot] = await db.query<{ installed: boolean }>(`
    select exists (select from information_schema.columns where table_schema = 'public'
      and table_name = 'enishi_letters' and column_name = 'ar_slot') as installed
  `);
  if (!arSlot.installed) {
    await db.exec(await readFile(new URL('../supabase/migrations/20261129140000_letter_ar_slot.sql', import.meta.url), 'utf8'));
  }
}
