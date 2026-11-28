/**
 * L3 — GEB
 * Input: サーバーの環境設定、認証・DB・HTTP アプリの各生成関数。
 * Output: 接続確認済みの HTTP リスナー。設定や接続に失敗すると起動エラー。
 * Pos: [L2](L2.md) API プロセスの開始と終了。
 * Effects/Dependencies: 環境ファイルから外部サービスの設定を読み、DB と HTTP ポートを開き、終了時に閉じる。
 */
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { createApp } from './app';
import { createSupabaseAuth } from './auth';
import { createFacilityProvider } from './facilities';
import { createDeepSeekSummarizer } from './footprint-summaries';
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
      summarizeLetters: createDeepSeekSummarizer(process.env.DEEPSEEK_API_KEY),
      facilityProvider: createFacilityProvider(process.env.GEOAPIFY_API_KEY),
      supabaseAuth,
      webOrigins: process.env.WEB_ORIGINS?.split(',').map((origin: string) => origin.trim()),
    });
    const server = await new Promise<ReturnType<typeof app.listen>>((done, reject) => {
      const listener = app.listen(port, host, () => done(listener));
      listener.once('error', reject);
    });
    console.info(`ENISHI API (${mode}) on http://${host}:${port}`);
    if (host === '127.0.0.1' || host === 'localhost') {
      console.info('LAN のスマホから接続する場合は HOST=0.0.0.0 で再起動してください。USB は adb reverse を使えます。');
    } else if (host === '0.0.0.0') {
      console.info(`スマホの EXPO_PUBLIC_API_URL には http://<PCのLANアドレス>:${port} を設定してください。0.0.0.0 は接続先には使えません。`);
    }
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
