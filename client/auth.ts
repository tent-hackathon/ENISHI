/**
 * L3 — GEB
 * Input: 認証入力、保存済みセッション、クライアントの実行モード。
 * Output: セッション、API 用トークン、認証・失効操作。
 * Pos: [L2](L2.md) 端末の認証状態と Supabase クライアントの管理。
 * Effects/Dependencies: 端末ストレージの読み書き、認証サービスへの通信、認証状態の購読。
 */
import 'react-native-url-polyfill/auto';
import { createClient, processLock, type Session as SupabaseSession } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import { useEffect, useState } from 'react';
import type { Credentials, Session } from '../shared/contracts';
import { apiUrl, ClientError, localAuthApi, serverMode, usesCompetitionApi } from './api';

// 大会 Web は同一オリジンに保存済みのセッションを引き継ぐ。
const competitionWeb = Platform.OS === 'web' && globalThis.location?.origin === apiUrl;
const storageKey = usesCompetitionApi && !competitionWeb ? 'enishi-competition-session' : 'enishi-preview-session';
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = serverMode === 'supabase' && supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, {
    auth: {
      ...(Platform.OS === 'web' ? {} : { storage: AsyncStorage }),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
      lock: processLock,
    },
  })
  : null;

function fromSupabase(session: SupabaseSession | null): Session | null {
  return session ? { userId: session.user.id, accessToken: session.access_token } : null;
}

function parseSession(raw: string | null) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Session;
    return typeof value.userId === 'string' && typeof value.accessToken === 'string' ? value : null;
  } catch {
    return null;
  }
}

async function readLocalSession() {
  return parseSession(Platform.OS === 'web'
    ? globalThis.localStorage.getItem(storageKey)
    : await SecureStore.getItemAsync(storageKey));
}

async function writeLocalSession(session: Session) {
  if (Platform.OS === 'web') {
    globalThis.localStorage.setItem(storageKey, JSON.stringify(session));
  } else {
    await SecureStore.setItemAsync(storageKey, JSON.stringify(session));
  }
}

const configurationError = 'Supabase の接続設定を確認してください。';

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    if (!supabase) {
      if (serverMode === 'supabase') {
        setError(configurationError);
        setReady(true);
      } else {
        void readLocalSession()
          .then(value => { if (mounted) setSession(value); })
          .catch(() => { if (mounted) setError('保存したログイン情報を読み込めませんでした。'); })
          .finally(() => { if (mounted) setReady(true); });
      }
      return () => { mounted = false; };
    }

    const client = supabase;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, value) => {
      setSession(fromSupabase(value));
      setReady(true);
    });
    const appState = Platform.OS !== 'web'
      ? AppState.addEventListener('change', state => {
        if (state === 'active') void client.auth.startAutoRefresh();
        else void client.auth.stopAutoRefresh();
      })
      : null;
    return () => {
      subscription.unsubscribe();
      appState?.remove();
    };
  }, []);

  async function authenticate(credentials: Credentials, signUp: boolean) {
    setError(null);
    if (serverMode === 'local') {
      const value = await (signUp ? localAuthApi.signUp : localAuthApi.signIn)(credentials);
      await writeLocalSession(value);
      setSession(value);
      return true;
    }
    if (!supabase) throw new Error(configurationError);
    const { data, error: authError } = signUp
      ? await supabase.auth.signUp(credentials)
      : await supabase.auth.signInWithPassword(credentials);
    if (authError?.code === 'email_not_confirmed') {
      throw new Error('確認メールを開いてからログインしてください。');
    }
    if (authError?.status === 429) throw new ClientError('RATE_LIMIT');
    if (authError?.status === 0 || (authError?.status && authError.status >= 500)) throw new ClientError('SERVER_ERROR');
    if (authError) {
      if (signUp) throw new Error('登録できませんでした。メールアドレスとパスワードを確認してください。');
      throw new ClientError('BAD_CREDENTIALS');
    }
    return !!data.session;
  }

  async function signOut() {
    if (supabase) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw new ClientError('SERVER_ERROR');
    } else if (session) {
      await localAuthApi.signOut(session.accessToken);
      await clearLocalSession(session.accessToken);
    }
  }

  async function getToken() {
    if (supabase) {
      const { data, error: tokenError } = await supabase.auth.getSession();
      if (tokenError?.status === 429) throw new ClientError('RATE_LIMIT');
      if (tokenError?.status === 0 || (tokenError?.status && tokenError.status >= 500)) {
        throw new ClientError('SERVER_ERROR');
      }
      if (data.session && data.session.user.id === session?.userId) return data.session.access_token;
    } else if (session) {
      return session.accessToken;
    }
    throw new ClientError('UNAUTHENTICATED');
  }

  async function clearLocalSession(token: string) {
    if (Platform.OS === 'web') {
      const storage = globalThis.localStorage;
      if (parseSession(storage.getItem(storageKey))?.accessToken === token) storage.removeItem(storageKey);
    } else if ((await readLocalSession())?.accessToken === token) {
      await SecureStore.deleteItemAsync(storageKey);
    }
    setSession(current => current?.accessToken === token ? null : current);
  }

  async function expireSession(token: string) {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token !== token) return;
      await supabase.auth.signOut({ scope: 'local' });
    } else {
      await clearLocalSession(token);
    }
    setError('ログインし直してください。');
  }

  return { session, ready, error, authenticate, signOut, getToken, expireSession };
}
