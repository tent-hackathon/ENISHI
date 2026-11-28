/**
 * L3 — GEB
 * Input: クライアントと Express が扱う操作・入力値。
 * Output: Zod の入力スキーマ、API の型（置き手紙と会話の足跡を含む）、エラーコード、共有定数。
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
export const DEFAULT_PLACE_RADIUS_METERS = 20;
export const LETTER_LIMIT = 200;
export const LETTER_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const letterInput = z.object({
  // PostgreSQL text accepts Unicode scalar values other than NUL.
  content: z.string().trim().min(1)
    .refine(value => !/[\u0000\uD800-\uDFFF]/u.test(value) && Array.from(value).length <= LETTER_LIMIT),
});
export type LetterInput = z.infer<typeof letterInput>;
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
const disclosureSettings = z.object({
  habits: z.boolean(), nickname: z.boolean(), bio: z.boolean(), details: z.boolean(),
});
export type DisclosureSettings = z.infer<typeof disclosureSettings>;
export const privateDisclosure: DisclosureSettings = { habits: false, nickname: false, bio: false, details: false };
export const profileInput = z.object({
  nickname: z.string().trim().min(1).max(NICKNAME_LIMIT),
  bio: z.string().trim().max(BIO_LIMIT),
  disclosure: disclosureSettings.partial().optional(),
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

export type ProfileInput = z.infer<typeof profileInput>;
export type Profile = Omit<ProfileInput, 'disclosure'> & { disclosure?: DisclosureSettings };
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

export type Place = z.output<typeof createPlaceInput>;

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
  profile: Profile;
  encounterCount: number;
  myConsent: boolean;
  conversationId: string | null;
  stage: number;
  remainingEncounters: number;
  canMatch: boolean;
  habits?: { categories: string[]; periods: string[] };
  details?: { spots: { name: string; count: number }[]; timeRanges: string[]; weekdays: number[] };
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
