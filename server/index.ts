import { config } from 'dotenv';
import { resolve } from 'node:path';
import { createApp } from './app';
import { createSupabaseAuth } from './auth';
import { openLocalDatabase, openPostgresDatabase } from './db';

config({ path: ['.env.local', '.env'], quiet: true });

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

async function main() {
  const mode = process.env.ENISHI_MODE ?? 'local';
  if (mode !== 'local' && mode !== 'supabase') throw new Error('ENISHI_MODE must be local or supabase');
  if (mode === 'local' && process.env.NODE_ENV === 'production') {
    throw new Error('Use ENISHI_MODE=supabase for production');
  }
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? '4000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');

  const supabaseAuth = mode === 'supabase'
    ? createSupabaseAuth(required('EXPO_PUBLIC_SUPABASE_URL'), required('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'))
    : undefined;
  const db = mode === 'supabase'
    ? openPostgresDatabase(required('DATABASE_URL'))
    : await openLocalDatabase(resolve(process.env.ENISHI_DATA_DIR ?? '.data/postgres'));
  try {
    await db.query('select 1 from public.enishi_places limit 1');
    const app = createApp({
      db,
      supabaseAuth,
      webOrigins: process.env.WEB_ORIGINS?.split(',').map((origin: string) => origin.trim()),
    });
    const server = await new Promise<ReturnType<typeof app.listen>>((done, reject) => {
      const listener = app.listen(port, host, () => done(listener));
      listener.once('error', reject);
    });
    console.info(`ENISHI API (${mode}) on http://${host}:${port}`);
    function shutdown() {
      server.close(() => {
        void db.close().catch(error => console.error(error));
      });
    }
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    await db.close();
    throw error;
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
