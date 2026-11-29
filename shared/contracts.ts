/**
 * L3 — GEB
 * Input: クライアントと Express が扱う操作・入力値。
 * Output: Zod の入力スキーマ、本人と公開プロフィールの型（よく行く場所の種類を含む）、積極度の表示文言、API の型、エラーコード、共有定数。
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
export const PLACE_NAME_LIMIT = 60;
export const PLACE_DESCRIPTION_LIMIT = 200;
/** Maximum distance from the selected place's center for a check-in. */
export const DEFAULT_PLACE_RADIUS_METERS = 75;
/** Window for the place a person visits most, shown as the atmosphere of their avatar. */
export const FREQUENT_PLACE_DAYS = 30;
export const LETTER_LIMIT = 200;
export const LETTER_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const letterInput = z.object({
  // PostgreSQL text accepts Unicode scalar values other than NUL.
  content: z.string().trim().min(1)
    .refine(value => !/[\u0000\uD800-\uDFFF]/u.test(value) && Array.from(value).length <= LETTER_LIMIT),
});
export type LetterInput = z.infer<typeof letterInput>;
/**
 * Places on the AR threads where a letter can be tied (検討中). A spot on the virtual threads,
 * shared by everyone at the place; it says nothing about where the writer was.
 */
export const AR_SLOTS = 60;
export const letterPostInput = letterInput.extend({
  arSlot: z.number().int().min(0).max(AR_SLOTS - 1).nullable().optional(),
});
export type LetterPostInput = z.infer<typeof letterPostInput>;
export interface Letter {
  id: string;
  userId: string;
  nickname: string;
  placeId: string;
  placeName: string;
  content: string;
  createdAt: string;
  expiresAt: string;
  replyCount: number;
  expired: boolean;
  /** Where the letter is tied on the AR threads (0–59), or null when not chosen. */
  arSlot: number | null;
}
export interface LetterReply {
  id: string;
  letterId: string;
  userId: string;
  nickname: string;
  content: string;
  createdAt: string;
}
export interface LetterDetail {
  letter: Letter;
  replies: LetterReply[];
  canReply: boolean;
}

export const uuid = z.uuid();
export const DATING_INTENTIONS = [
  'いい人がいれば付き合いたい',
  'ゆっくり恋人を探したい',
  'できれば早く恋人を作りたい',
  '今すぐにでも恋人が欲しい',
] as const;
export function datingIntentionText(level: number | null | undefined) {
  return level == null ? '未設定' : `${'♥'.repeat(level)}${'♡'.repeat(4 - level)} ${DATING_INTENTIONS[level - 1]}`;
}
export const profileInput = z.object({
  nickname: z.string().trim().min(1).max(NICKNAME_LIMIT),
  bio: z.string().trim().max(BIO_LIMIT),
  gender: z.enum(['female', 'male', 'other', 'undisclosed']).nullable().optional(),
  oppositeGenderOnly: z.boolean().optional(),
  femaleLedMatching: z.boolean().optional(),
  datingIntentionLevel: z.number().int().min(1).max(4).nullable().optional(),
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
const placeText = z.string().trim().regex(/^[^\u0000\uD800-\uDFFF]*$/u);
export const createPlaceInput = z.object({
  id: uuid.toLowerCase(),
  name: placeText.min(1).max(PLACE_NAME_LIMIT),
  description: placeText.max(PLACE_DESCRIPTION_LIMIT).default(''),
  kind: z.enum(['culture', 'dining', 'gate']).default('culture'),
  latitude: checkInInput.shape.latitude,
  longitude: checkInInput.shape.longitude,
  // Older APKs send the user-selected radius (10–200 m). All new places use the venue radius.
  radiusMeters: z.number().int().min(10).max(200)
    .transform((): number => DEFAULT_PLACE_RADIUS_METERS).default(DEFAULT_PLACE_RADIUS_METERS),
});
export type CreatePlaceInput = z.input<typeof createPlaceInput>;
export const nearbyPlacesInput = checkInInput.pick({ latitude: true, longitude: true });
const queryNumber = z.string().trim().min(1).max(32).transform(Number);
export const nearbyPlacesQuery = z.object({
  latitude: queryNumber.pipe(nearbyPlacesInput.shape.latitude),
  longitude: queryNumber.pipe(nearbyPlacesInput.shape.longitude),
});
export const importFacilityInput = z.object({ providerId: z.string().min(2).max(2048) });
export interface NearbyFacility extends Place { providerId: string }
export interface NearbyPlaces { places: NearbyFacility[]; radiusMeters: number }
export const checkOutInput = z.object({ discard: z.boolean().optional() });
export const messageInput = z.object({
  id: uuid,
  body: z.string().trim().min(1).max(MESSAGE_LIMIT),
});

export type Profile = z.infer<typeof profileInput>;
/** Profile shown to others: candidates and conversation partners. */
export type PublicProfile = Pick<Profile, 'nickname' | 'bio' | 'datingIntentionLevel'> & {
  /**
   * Kind of the public place the person checked in at most in the last FREQUENT_PLACE_DAYS days,
   * excluding discarded stays and stays exceeding MAX_VISIT_HOURS. Null without such stays.
   */
  frequentPlaceKind: PlaceKind | null;
};
/** The person's own profile as the API returns it to them. */
export type OwnProfile = Profile & Pick<PublicProfile, 'frequentPlaceKind'>;
export type Credentials = z.infer<typeof credentialsInput>;
export type CheckInInput = z.infer<typeof checkInInput>;
export type MessageInput = z.infer<typeof messageInput>;

export interface Session {
  userId: string;
  accessToken: string;
}

export interface Me {
  userId: string;
  profile: OwnProfile | null;
}

export type Place = z.output<typeof createPlaceInput>;
export type PlaceKind = Place['kind'];

export interface Visit {
  id: string;
  placeId: string;
  checkedInAt: string;
  checkedOutAt: string | null;
  discarded: boolean;
}

/** Coarse Japan-time band of an encounter. Exact times are never sent to the other person. */
export type TimeBand = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

/**
 * One counted encounter of a conversation's pair, with the 置き手紙 (letters) each
 * person posted at that place during the stays that actually overlapped. Letters
 * posted during other stays that day, deleted letters and expired letters are excluded.
 */
export interface Footprint {
  placeId: string;
  /** Japan date of the encounter, YYYY-MM-DD. */
  localDate: string;
  /** Null when no overlapping stays remain for the encounter. */
  timeBand: TimeBand | null;
  /** Letter bodies, oldest first. */
  mine: string[];
  theirs: string[];
  /** Refresh visible text at this minute boundary. The posting time stays private. */
  expiresAt?: string | null;
  /** Opaque version of the two authors' currently visible letters, when AI is enabled. */
  summaryVersion?: string;
  /** Present when the server has a cached result, including no shared topic. */
  summary?: string | null;
}

export interface Candidate {
  personId: string;
  profile: PublicProfile;
  canWithdraw: boolean;
  encounterCount: number;
  myConsent: boolean;
  conversationId: string | null;
}

export interface Conversation {
  id: string;
  personId: string;
  profile: PublicProfile;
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
  | 'PLACES_UNAVAILABLE'
  | 'UNAUTHENTICATED'
  | 'BAD_CREDENTIALS'
  | 'EMAIL_IN_USE'
  | 'RATE_LIMIT'
  | 'INVALID_INPUT'
  | 'PROFILE_REQUIRED'
  | 'PLACE_NOT_FOUND'
  | 'PLACE_ID_CONFLICT'
  | 'TOO_FAR'
  | 'ACTIVE_VISIT'
  | 'VISIT_NOT_FOUND'
  | 'LETTER_CHECK_IN_REQUIRED'
  | 'LETTER_NOT_FOUND'
  | 'LETTER_EXPIRED'
  | 'LETTER_FORBIDDEN'
  | 'NOT_A_CANDIDATE'
  | 'CONVERSATION_NOT_FOUND'
  | 'MESSAGE_ID_CONFLICT'
  | 'NOT_FOUND'
  | 'SERVER_ERROR';

export interface ErrorResponse {
  error: { code: ErrorCode; distanceMeters?: number; radiusMeters?: number };
}
