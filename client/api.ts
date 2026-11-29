/**
 * L3 — GEB
 * Input: 画面の要求、API URL とプラットフォーム、現在のトークン取得処理。
 * Output: 接続設定の検証結果、型付きの業務 API 呼び出し、失敗時のエラーと表示文。
 * Pos: [L2](L2.md) スマートフォンと Web に共通の HTTP 窓口。
 * Effects/Dependencies: API に15秒の接続期限で通信し、接続失敗を記録、未認証応答ではセッション失効処理を呼ぶ。
 */
import 'react-native-url-polyfill/auto';
import type { NearbyPlaces } from '../shared/contracts';
import { Platform } from 'react-native';
import type {
  Candidate, CheckInInput, Conversation, CreatePlaceInput, Credentials, ErrorCode, ErrorResponse, Footprint, Me,
  Message, MessageInput, MessagePage, Place, Profile, ServerMode, Session, Visit,
  Letter, LetterDetail, LetterInput, LetterPostInput, LetterReply,
} from '../shared/contracts';

// Expo がバンドル時に置換するため、環境変数は直接参照する。
export const serverMode: ServerMode = process.env.EXPO_PUBLIC_ENISHI_MODE === 'supabase' ? 'supabase' : 'local';
const competitionUrl = 'https://desktop-63kmdde.tailfe88c7.ts.net';
const now = Date.now();
const competitionOpen = now >= Date.parse('2026-11-28T00:00:00+09:00')
  && now < Date.parse('2026-11-30T00:00:00+09:00');

function defaultApiUrl() {
  if (serverMode === 'supabase') return '';
  if (competitionOpen) return competitionUrl;
  return Platform.OS === 'web' ? 'http://localhost:4000' : '';
}

export const apiUrl = (process.env.EXPO_PUBLIC_API_URL?.trim() || defaultApiUrl()).replace(/\/+$/, '');
export const usesCompetitionApi = apiUrl === competitionUrl;

export const apiConfigurationError = (() => {
  const help = 'EXPO_PUBLIC_API_URL を設定してください。Wi-Fi / Expo Go は http://PCのLANアドレス:4000、USB / adb reverse は http://127.0.0.1:4000 を使い、Expo を再読み込み、APK は再ビルドしてください。';
  if (!apiUrl) return `API の接続先が未設定です。${help}`;
  try {
    const url = new URL(apiUrl);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) return help;
    if (['0.0.0.0', '[::]'].includes(url.hostname)) return `API の待受アドレスではなくPCのLANアドレスを指定してください。${help}`;
    if (Platform.OS !== 'web' && url.hostname === 'localhost') return `端末の localhost はPCではありません。${help}`;
    return '';
  } catch { return `API URL の形式が不正です。${help}`; }
})();

export function connectionErrorText() {
  if (apiUrl.startsWith('https://')) {
    return `API に接続できません: ${apiUrl}。インターネット接続と ${apiUrl}/health の応答を確認してください。`;
  }
  return `API に接続できません: ${apiUrl}。端末のブラウザーで ${apiUrl}/health を確認してください。Wi-Fi は同じネットワーク・HOST=0.0.0.0・Windows Firewall、USB は adb reverse tcp:4000 tcp:4000 を確認してください。Android APK の HTTP 接続には ENISHI_ALLOW_LOCAL_HTTP=1 での再ビルドが必要です。`;
}

export class ClientError extends Error {
  constructor(public code: ErrorCode, public details?: ErrorResponse['error']) {
    super(code);
  }
}

const messages: Record<ErrorCode, string> = {
  PLACES_UNAVAILABLE: '周辺施設を読み込めませんでした。もう一度検索するか、「スポットを追加」から場所を登録してください。',
  UNAUTHENTICATED: 'ログイン情報の有効期限が切れました。もう一度ログインしてください。',
  BAD_CREDENTIALS: 'メールアドレスまたはパスワードを確認してください。',
  EMAIL_IN_USE: 'このメールアドレスは登録済みです。ログインしてください。',
  RATE_LIMIT: '操作が続きました。少し待ってからお試しください。',
  INVALID_INPUT: '入力内容を確認してください。',
  PROFILE_REQUIRED: 'チェックインの前にプロフィールを保存してください。',
  PLACE_NOT_FOUND: 'この場所は現在チェックインできません。',
  PLACE_ID_CONFLICT: 'スポットの登録を確認できませんでした。もう一度登録してください。',
  TOO_FAR: '選んだ場所の近くでチェックインしてください。',
  ACTIVE_VISIT: 'すでにチェックインしています。現在の滞在を終了してください。',
  VISIT_NOT_FOUND: 'この滞在は見つかりませんでした。',
  LETTER_CHECK_IN_REQUIRED: 'この場所に有効なチェックインが必要です。',
  LETTER_NOT_FOUND: 'この置き手紙は削除されたか、見つかりませんでした。',
  LETTER_EXPIRED: 'この置き手紙の公開期間は終了しました。',
  LETTER_FORBIDDEN: '自分の置き手紙だけを削除できます。',
  NOT_A_CANDIDATE: 'この人とはまだ縁を結べません。',
  CONVERSATION_NOT_FOUND: 'このトークを開けませんでした。',
  MESSAGE_ID_CONFLICT: '送信を確認できませんでした。画面を開き直してお試しください。',
  NOT_FOUND: '画面に必要なデータが見つかりませんでした。',
  SERVER_ERROR: 'サーバーに接続できませんでした。時間をおいてお試しください。',
};

export function errorText(error: unknown) {
  if (error instanceof ClientError) {
    if (error.code === 'TOO_FAR' && error.details?.distanceMeters !== undefined) {
      return `現在地から約 ${error.details.distanceMeters.toLocaleString('ja-JP')} m 離れています。半径 ${error.details.radiusMeters} m 以内でお試しください。`;
    }
    return messages[error.code] ?? messages.SERVER_ERROR;
  }
  return error instanceof Error ? error.message : messages.SERVER_ERROR;
}

async function request<T>(method: string, path: string, body?: object, token?: string) {
  if (apiConfigurationError) throw new Error(apiConfigurationError);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${apiUrl}${path}`, {
      signal: controller.signal,
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 204) return undefined as T;
    let data: T | ErrorResponse;
    try {
      data = await response.json();
    } catch (reason) {
      if (controller.signal.aborted) throw reason;
      throw new ClientError('SERVER_ERROR');
    }
    if (!response.ok) {
      const error = (data as ErrorResponse)?.error;
      throw new ClientError(error?.code ?? 'SERVER_ERROR', error);
    }
    return data as T;
  } catch (reason) {
    if (reason instanceof ClientError) throw reason;
    console.warn(`[ENISHI API] ${method} ${path.split('?')[0]}: connection failed or timed out; ${apiUrl}`);
    throw new Error(connectionErrorText());
  } finally {
    clearTimeout(timeout);
  }
}

export const localAuthApi = {
  signUp: (value: Credentials) => request<Session>('POST', '/v1/auth/signup', value),
  signIn: (value: Credentials) => request<Session>('POST', '/v1/auth/login', value),
  signOut: (token: string) => request<void>('POST', '/v1/auth/logout', undefined, token),
};

export function createApi(getToken: () => Promise<string>, onExpired: (token: string) => Promise<void>) {
  // The same session API survives tab changes. A reopened screen must read after the previous write.
  let visitWrite: Promise<Visit> | undefined;
  let placeWrite: Promise<Place> | undefined;
  function trackVisitWrite(request: Promise<Visit>) {
    visitWrite = request;
    return request;
  }
  async function authenticated<T>(method: string, path: string, body?: object) {
    const token = await getToken();
    try {
      return await request<T>(method, path, body, token);
    } catch (error) {
      if (error instanceof ClientError && error.code === 'UNAUTHENTICATED') await onExpired(token);
      throw error;
    }
  }
  return {
    letters: (placeId: string) => authenticated<Letter[]>('GET', `/v1/places/${encodeURIComponent(placeId)}/letters`),
    postLetter: (placeId: string, input: LetterPostInput) => authenticated<Letter>('POST', `/v1/places/${encodeURIComponent(placeId)}/letters`, input),
    myLetters: () => authenticated<Letter[]>('GET', '/v1/me/letters'),
    letter: (id: string) => authenticated<LetterDetail>('GET', `/v1/letters/${id}`),
    letterReplies: (id: string) => authenticated<LetterReply[]>('GET', `/v1/letters/${id}/replies`),
    replyLetter: (id: string, input: LetterInput) => authenticated<LetterReply>('POST', `/v1/letters/${id}/replies`, input),
    deleteLetter: (id: string) => authenticated<void>('DELETE', `/v1/letters/${id}`),
    me: () => authenticated<Me>('GET', '/v1/me'),
    saveProfile: (profile: Profile) => authenticated<Me>('PUT', '/v1/me', profile),
    places: async () => {
      await placeWrite?.catch(() => undefined);
      return authenticated<Place[]>('GET', '/v1/places');
    },
    createPlace: (input: CreatePlaceInput) => {
      placeWrite = authenticated<Place>('POST', '/v1/places', input);
      return placeWrite;
    },
    nearbyPlaces: (latitude: number, longitude: number) => authenticated<NearbyPlaces>(
      'POST', '/v1/places/nearby', { latitude, longitude },
    ),
    importFacility: (providerId: string) => {
      placeWrite = authenticated<Place>('POST', '/v1/places/from-facility', { providerId });
      return placeWrite;
    },
    activeVisit: async () => {
      await visitWrite?.catch(() => undefined);
      return authenticated<Visit | null>('GET', '/v1/visits/active');
    },
    checkIn: (value: CheckInInput) => trackVisitWrite(authenticated<Visit>('POST', '/v1/visits', value)),
    checkOut: (id: string, discard = false) => trackVisitWrite(
      authenticated<Visit>('PUT', `/v1/visits/${id}/checkout`, { discard }),
    ),
    candidates: () => authenticated<Candidate[]>('GET', '/v1/candidates'),
    candidate: (id: string) => authenticated<Candidate>('GET', `/v1/candidates/${id}`),
    withdrawConsent: (id: string) => authenticated<void>('DELETE', `/v1/candidates/${id}/consent`),
    consent: (id: string) => authenticated<{ conversationId: string | null }>('PUT', `/v1/candidates/${id}/consent`),
    conversations: () => authenticated<Conversation[]>('GET', '/v1/conversations'),
    footprints: (id: string) => authenticated<Footprint[]>('GET', `/v1/conversations/${id}/footprints`),
    footprintSummary: (id: string, footprint: Footprint, version: string) =>
      authenticated<{ summary: string | null }>('GET', `/v1/conversations/${id}/footprints/${encodeURIComponent(footprint.placeId)}/${encodeURIComponent(footprint.localDate)}/summary?version=${encodeURIComponent(version)}`),
    messages: (id: string, before?: string) => authenticated<MessagePage>(
      'GET', `/v1/conversations/${id}/messages${before ? `?before=${before}` : ''}`,
    ),
    send: (id: string, input: MessageInput) => authenticated<Message>('POST', `/v1/conversations/${id}/messages`, input),
  };
}

export type EnishiApi = ReturnType<typeof createApi>;
