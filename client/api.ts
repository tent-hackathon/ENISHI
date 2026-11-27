/**
 * L3 — GEB
 * Input: 画面の要求と現在のトークン取得処理。
 * Output: 型付きの業務 API 呼び出し、失敗時のエラーと表示文。
 * Pos: [L2](L2.md) スマートフォンと Web に共通の HTTP 窓口。
 * Effects/Dependencies: 設定された API に通信し、未認証応答ではセッション失効処理を呼ぶ。
 */
import type {
  Candidate, CheckInInput, Conversation, Credentials, ErrorCode, ErrorResponse, Me,
  Message, MessageInput, MessagePage, Place, Profile, ServerMode, Session, Visit,
} from '../shared/contracts';

export const apiUrl = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
export const serverMode: ServerMode = process.env.EXPO_PUBLIC_ENISHI_MODE === 'supabase' ? 'supabase' : 'local';

export class ClientError extends Error {
  constructor(public code: ErrorCode, public details?: ErrorResponse['error']) {
    super(code);
  }
}

const messages: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'ログイン情報の有効期限が切れました。もう一度ログインしてください。',
  BAD_CREDENTIALS: 'メールアドレスまたはパスワードを確認してください。',
  EMAIL_IN_USE: 'このメールアドレスは登録済みです。ログインしてください。',
  RATE_LIMIT: '操作が続きました。少し待ってからお試しください。',
  INVALID_INPUT: '入力内容を確認してください。',
  PROFILE_REQUIRED: 'チェックインの前にプロフィールを保存してください。',
  PLACE_NOT_FOUND: 'この場所は現在チェックインできません。',
  TOO_FAR: '選んだ場所の近くでチェックインしてください。',
  ACTIVE_VISIT: 'すでにチェックインしています。現在の滞在を終了してください。',
  VISIT_NOT_FOUND: 'この滞在は見つかりませんでした。',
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
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ClientError('SERVER_ERROR');
  }
  if (response.status === 204) return undefined as T;
  let data: T | ErrorResponse;
  try {
    data = await response.json();
  } catch {
    throw new ClientError('SERVER_ERROR');
  }
  if (!response.ok) {
    const error = (data as ErrorResponse).error;
    throw new ClientError(error?.code ?? 'SERVER_ERROR', error);
  }
  return data as T;
}

export const localAuthApi = {
  signUp: (value: Credentials) => request<Session>('POST', '/v1/auth/signup', value),
  signIn: (value: Credentials) => request<Session>('POST', '/v1/auth/login', value),
  signOut: (token: string) => request<void>('POST', '/v1/auth/logout', undefined, token),
};

export function createApi(getToken: () => Promise<string>, onExpired: (token: string) => Promise<void>) {
  // The same session API survives tab changes. A reopened screen must read after the previous write.
  let visitWrite: Promise<Visit> | undefined;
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
    me: () => authenticated<Me>('GET', '/v1/me'),
    saveProfile: (profile: Profile) => authenticated<Me>('PUT', '/v1/me', profile),
    places: () => authenticated<Place[]>('GET', '/v1/places'),
    activeVisit: async () => {
      await visitWrite?.catch(() => undefined);
      return authenticated<Visit | null>('GET', '/v1/visits/active');
    },
    checkIn: (value: CheckInInput) => trackVisitWrite(authenticated<Visit>('POST', '/v1/visits', value)),
    checkOut: (id: string, discard = false) => trackVisitWrite(
      authenticated<Visit>('PUT', `/v1/visits/${id}/checkout`, { discard }),
    ),
    candidates: () => authenticated<Candidate[]>('GET', '/v1/candidates'),
    consent: (id: string) => authenticated<{ conversationId: string | null }>('PUT', `/v1/candidates/${id}/consent`),
    conversations: () => authenticated<Conversation[]>('GET', '/v1/conversations'),
    messages: (id: string, before?: string) => authenticated<MessagePage>(
      'GET', `/v1/conversations/${id}/messages${before ? `?before=${before}` : ''}`,
    ),
    send: (id: string, input: MessageInput) => authenticated<Message>('POST', `/v1/conversations/${id}/messages`, input),
  };
}

export type EnishiApi = ReturnType<typeof createApi>;
