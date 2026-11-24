/**
 * L3 — GEB
 * Input: Bearer トークン、ローカル登録・ログイン時の資格情報。
 * Output: 照合済みユーザー ID またはローカルセッション。
 * Pos: [L2](L2.md) Express で本人を確定する認証境界。
 * Effects/Dependencies: ローカルではハッシュ化した資格情報・セッションを DB に保存し、Supabase では Auth に照会する。
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import type { Credentials, Session } from '../shared/contracts';
import type { Database, Sql } from './db';
import { ApiError } from './errors';

const deriveKey = promisify(scrypt);
const missingAccountHash = '0'.repeat(32) + ':' + '0'.repeat(128);

export interface Auth {
  verify(token: string): Promise<string>;
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

async function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  const key = (await deriveKey(password, salt, 64)) as Buffer;
  return `${salt}:${key.toString('hex')}`;
}

async function issueSession(db: Sql, userId: string): Promise<Session> {
  const accessToken = randomBytes(32).toString('base64url');
  await db.query('delete from enishi_local_auth.sessions where expires_at <= now()');
  await db.query(
    "insert into enishi_local_auth.sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '30 days')",
    [tokenHash(accessToken), userId],
  );
  return { userId, accessToken };
}

export function createLocalAuth(db: Database) {
  return {
    async signUp(credentials: Credentials) {
      const hash = await passwordHash(credentials.password);
      return db.transaction(async (transaction) => {
        const [account] = await transaction.query<{ id: string }>(
          'insert into enishi_local_auth.accounts (email, password_hash) values ($1, $2) on conflict (email) do nothing returning id',
          [credentials.email, hash],
        );
        if (!account) throw new ApiError(409, 'EMAIL_IN_USE');
        return issueSession(transaction, account.id);
      });
    },
    async signIn(credentials: Credentials) {
      const [account] = await db.query<{ id: string; password_hash: string }>(
        'select id, password_hash from enishi_local_auth.accounts where email = $1',
        [credentials.email],
      );
      const storedHash = account?.password_hash ?? missingAccountHash;
      const attemptedHash = await passwordHash(credentials.password, storedHash.split(':')[0]);
      if (!timingSafeEqual(Buffer.from(storedHash), Buffer.from(attemptedHash)) || !account) {
        throw new ApiError(401, 'BAD_CREDENTIALS');
      }
      return db.transaction((transaction) => issueSession(transaction, account.id));
    },
    async signOut(token: string) {
      await db.query('delete from enishi_local_auth.sessions where token_hash = $1', [tokenHash(token)]);
    },
    async verify(token: string) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(401, 'UNAUTHENTICATED');
      const [session] = await db.query<{ user_id: string }>(
        'select user_id from enishi_local_auth.sessions where token_hash = $1 and expires_at > now()',
        [tokenHash(token)],
      );
      if (!session) throw new ApiError(401, 'UNAUTHENTICATED');
      return session.user_id;
    },
  };
}

export function createSupabaseAuth(url: string, publishableKey: string): Auth {
  const supabase = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return {
    async verify(token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (error?.status === 429) throw new ApiError(429, 'RATE_LIMIT');
      if (error && (!error.status || error.status >= 500)) throw new ApiError(503, 'SERVER_ERROR');
      if (error || !data.user) throw new ApiError(401, 'UNAUTHENTICATED');
      return data.user.id;
    },
  };
}
