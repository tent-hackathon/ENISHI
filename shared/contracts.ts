/**
 * L3 — GEB
 * Input: クライアントと Express が扱う操作・入力値。
 * Output: Zod の入力スキーマ、API の型（滞在の置き手紙と会話の足跡を含む）、エラーコード、共有定数。
 * Pos: [L2](L2.md) API の型と判定で共有する値の定義元。
 * Effects/Dependencies: Zod に依存する。通信や永続化は呼び出し側が行う。
 */
import { z } from 'zod';

export const ENCOUNTER_SECONDS = 300;
export const MAX_VISIT_HOURS = 6;
export const CANDIDATE_ENCOUNTERS = 3;
export const ENCOUNTER_TIMEZONE = 'Asia/Tokyo';
export const NICKNAME_LIMIT = 30;
export const BIO_LIMIT = 160;
export const MESSAGE_LIMIT = 1000;
export const MEMO_LIMIT = 140;

export const uuid = z.uuid();
export const profileInput = z.object({
  nickname: z.string().trim().min(1).max(NICKNAME_LIMIT),
  bio: z.string().trim().max(BIO_LIMIT),
});
export const credentialsInput = z.object({
  email: z.email().max(254).trim().toLowerCase(),
  password: z.string().min(8).max(128),
});
export const checkInInput = z.object({
  id: uuid,
  placeId: z.string().min(1).max(50),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const checkOutInput = z.object({ discard: z.boolean().optional() });
/** An empty memo removes the note from the visit. */
export const memoInput = z.object({ memo: z.string().trim().max(MEMO_LIMIT) });
export const messageInput = z.object({
  id: uuid,
  body: z.string().trim().min(1).max(MESSAGE_LIMIT),
});

export type Profile = z.infer<typeof profileInput>;
export type Credentials = z.infer<typeof credentialsInput>;
export type CheckInInput = z.infer<typeof checkInInput>;
export type MessageInput = z.infer<typeof messageInput>;

export interface Session {
  userId: string;
  accessToken: string;
}

export interface Me {
  userId: string;
  profile: Profile | null;
}

export interface Place {
  id: string;
  name: string;
  description: string;
  kind: 'culture' | 'dining' | 'gate';
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface Visit {
  id: string;
  placeId: string;
  checkedInAt: string;
  checkedOutAt: string | null;
  discarded: boolean;
  memo: string | null;
}

/** Coarse Japan-time band of an encounter. Exact times are never sent to the other person. */
export type TimeBand = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

/**
 * One counted encounter of a conversation's pair, with the notes left on the
 * stays that actually overlapped. Notes from other stays that day are excluded.
 */
export interface Footprint {
  placeId: string;
  /** Japan date of the encounter, YYYY-MM-DD. */
  localDate: string;
  /** Null when no overlapping stays remain for the encounter. */
  timeBand: TimeBand | null;
  mine: string[];
  theirs: string[];
}

export interface Candidate {
  personId: string;
  profile: Profile;
  encounterCount: number;
  myConsent: boolean;
  conversationId: string | null;
}

export interface Conversation {
  id: string;
  personId: string;
  profile: Profile;
  lastMessage: string | null;
  lastMessageAt: string | null;
}

export interface Message {
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
}

export interface MessagePage {
  messages: Message[];
  olderCursor: string | null;
}

export type ServerMode = 'local' | 'supabase';

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'BAD_CREDENTIALS'
  | 'EMAIL_IN_USE'
  | 'RATE_LIMIT'
  | 'INVALID_INPUT'
  | 'PROFILE_REQUIRED'
  | 'PLACE_NOT_FOUND'
  | 'TOO_FAR'
  | 'ACTIVE_VISIT'
  | 'VISIT_NOT_FOUND'
  | 'NOT_A_CANDIDATE'
  | 'CONVERSATION_NOT_FOUND'
  | 'MESSAGE_ID_CONFLICT'
  | 'NOT_FOUND'
  | 'SERVER_ERROR';

export interface ErrorResponse {
  error: { code: ErrorCode; distanceMeters?: number; radiusMeters?: number };
}
