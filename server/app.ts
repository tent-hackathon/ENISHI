/**
 * L3 — GEB
 * Input: HTTP 要求、DB、認証プロバイダー、時計、許可する配信元。
 * Output: 照合済みの本人に対応する API 応答。
 * Pos: [L2](L2.md) Express の入力検証・認証・業務ルーティング。
 * Effects/Dependencies: プロフィール設定をロックして保存し、性別・異性限定・モード変更時は未成立の同意をリセットする。本人のプロフィールにはよく行く場所の種類を添える。地点・滞在・会話・置き手紙・足跡の操作を各サービスに渡す。
 */
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import {
  checkInInput, checkOutInput, createPlaceInput, credentialsInput, importFacilityInput, letterInput, letterPostInput,
  messageInput, nearbyPlacesInput, nearbyPlacesQuery, profileInput, uuid, type OwnProfile, type Profile,
} from '../shared/contracts';
import { createLocalAuth, type Auth } from './auth';
import { createConnections } from './connections';
import { createFootprints } from './footprints';
import type { SummarizeLetters } from './footprint-summaries';
import type { Database } from './db';
import { ApiError } from './errors';
import { createVisits, frequentPlaceKindSql } from './visits';
import { createLetters } from './letters';
import { createFacilityProvider, type FacilityProvider } from './facilities';

interface AppOptions {
  summarizeLetters?: SummarizeLetters;
  facilityProvider?: FacilityProvider;
  db: Database;
  supabaseAuth?: Auth;
  clock?: () => Date;
  webOrigins?: string[];
}

function readInput<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(400, 'INVALID_INPUT');
  return result.data;
}

function bearer(req: Request) {
  const token = req.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token || token.length > 12_000) throw new ApiError(401, 'UNAUTHENTICATED');
  return token;
}

export function createApp({ db, supabaseAuth, summarizeLetters, facilityProvider = createFacilityProvider(undefined), clock = () => new Date(), webOrigins = [] }: AppOptions) {
  const app = express();
  const origins = new Set(['http://localhost:8081', 'http://127.0.0.1:8081', ...webOrigins]);
  app.disable('x-powered-by');
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || origins.has(origin)),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  }));
  app.use(express.json({ limit: '16kb' }));
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const localAuth = supabaseAuth ? null : createLocalAuth(db);
  const auth = supabaseAuth ?? localAuth!;
  const visits = createVisits(db, clock);
  const connections = createConnections(db, clock);
  const footprints = createFootprints(db, clock, summarizeLetters);
  const letters = createLetters(db, clock);
  app.get('/health', (_req, res) => {
    res.json({ ok: true, mode: localAuth ? 'local' : 'supabase' });
  });

  if (localAuth) {
    const attempts = new Map<string, { expires: number; count: number }>();
    function checkRate(req: Request) {
      const now = Date.now();
      for (const [ip, attempt] of attempts) {
        if (attempt.expires <= now) attempts.delete(ip);
      }
      const ip = req.ip ?? 'local';
      const attempt = attempts.get(ip) ?? { expires: now + 60_000, count: 0 };
      if (attempt.count >= 30) throw new ApiError(429, 'RATE_LIMIT');
      attempt.count++;
      attempts.set(ip, attempt);
    }
    app.post('/v1/auth/signup', async (req, res) => {
      checkRate(req);
      res.status(201).json(await localAuth.signUp(readInput(credentialsInput, req.body)));
    });
    app.post('/v1/auth/login', async (req, res) => {
      checkRate(req);
      res.json(await localAuth.signIn(readInput(credentialsInput, req.body)));
    });
    app.post('/v1/auth/logout', async (req, res) => {
      await localAuth.signOut(bearer(req));
      res.status(204).end();
    });
  }

  const api = express.Router();
  app.use('/v1', api);
  api.use(async (req, res, next) => {
    res.locals.userId = await auth.verify(bearer(req));
    next();
  });

  async function me(userId: string) {
    const [profile] = await db.query<OwnProfile>(`select profile.nickname, profile.bio, profile.gender,
      profile.opposite_gender_only as "oppositeGenderOnly", profile.female_led_matching as "femaleLedMatching",
      profile.dating_intention_level as "datingIntentionLevel",
      ${frequentPlaceKindSql('profile.user_id', '$2')} as "frequentPlaceKind"
      from public.enishi_profiles profile where profile.user_id = $1`, [userId, clock().toISOString()]);
    return { userId, profile: profile ?? null };
  }
  api.get('/me', async (_req, res) => {
    res.json(await me(res.locals.userId));
  });
  api.put('/me', async (req, res) => {
    const userId: string = res.locals.userId;
    const input = readInput(profileInput, req.body);
    await db.transaction(async transaction => {
      // Claim the row first so concurrent first-time saves wait for its owner to commit.
      const [created] = await transaction.query(`insert into public.enishi_profiles (user_id, nickname, bio)
        values ($1, $2, $3) on conflict (user_id) do nothing returning user_id`, [userId, input.nickname, input.bio]);
      // In READ COMMITTED this next statement sees the winner's settings and takes
      // the same profile lock as consent/withdrawal before touching any pair.
      const [previous] = created ? [] : await transaction.query<Profile>(`select nickname, bio, gender,
        opposite_gender_only as "oppositeGenderOnly", female_led_matching as "femaleLedMatching", dating_intention_level as "datingIntentionLevel"
        from public.enishi_profiles where user_id = $1 for update`, [userId]);
      const next = { gender: null, oppositeGenderOnly: false, femaleLedMatching: true, datingIntentionLevel: null, ...previous, ...input };
      if (next.gender !== 'male' && next.gender !== 'female') {
        if (input.oppositeGenderOnly === true) throw new ApiError(400, 'INVALID_INPUT');
        next.oppositeGenderOnly = false;
      }
      if (!next.oppositeGenderOnly && input.datingIntentionLevel !== undefined
        && input.datingIntentionLevel !== previous?.datingIntentionLevel) throw new ApiError(400, 'INVALID_INPUT');
      await transaction.query(`
        update public.enishi_profiles set nickname = $2, bio = $3, gender = $4,
          female_led_matching = $5, dating_intention_level = $6, opposite_gender_only = $7
        where user_id = $1
      `, [userId, next.nickname, next.bio, next.gender, next.femaleLedMatching, next.datingIntentionLevel, next.oppositeGenderOnly]);
      if (previous && (previous.oppositeGenderOnly !== next.oppositeGenderOnly || previous.gender !== next.gender || previous.femaleLedMatching !== next.femaleLedMatching)) {
        // A changed visibility policy requires fresh consent; established chats are immutable.
        await transaction.query(`update public.enishi_consents c set user_a_agreed = false, user_b_agreed = false
          where $1::uuid in (c.user_a, c.user_b) and not exists (
            select 1 from public.enishi_conversations chat where (chat.user_a, chat.user_b) = (c.user_a, c.user_b)
          )`, [userId]);
      }
    });
    res.json(await me(userId));
  });
  api.get('/places', async (_req, res) => {
    res.json(await visits.places());
  });
  const facilityRequests = new Map<string, { count: number; expires: number }>();
  function limitFacilities(userId: string) {
    const now = Date.now();
    for (const [id, request] of facilityRequests) if (request.expires <= now) facilityRequests.delete(id);
    const request = facilityRequests.get(userId) ?? { count: 0, expires: now + 60_000 };
    if (request.count >= 20) throw new ApiError(429, 'RATE_LIMIT');
    request.count++;
    facilityRequests.set(userId, request);
  }
  async function searchNearby(req: Request, res: Response) {
    limitFacilities(res.locals.userId);
    const { latitude, longitude } = req.method === 'POST'
      ? readInput(nearbyPlacesInput, req.body)
      : readInput(nearbyPlacesQuery, req.query);
    res.json(await facilityProvider.nearby(latitude, longitude));
  }
  api.route('/places/nearby').get(searchNearby).post(searchNearby);
  api.post('/places/from-facility', async (req, res) => {
    limitFacilities(res.locals.userId);
    const { providerId } = readInput(importFacilityInput, req.body);
    const { providerId: _providerId, ...place } = await facilityProvider.resolve(providerId);
    res.status(201).json(await visits.createPlace(place, 'facility'));
  });
  api.post('/places', async (req, res) => {
    res.status(201).json(await visits.createPlace(readInput(createPlaceInput, req.body)));
  });
  api.get('/visits/active', async (_req, res) => {
    res.json(await visits.active(res.locals.userId));
  });
  api.post('/visits', async (req, res) => {
    res.status(201).json(await visits.checkIn(res.locals.userId, readInput(checkInInput, req.body)));
  });
  api.put('/visits/:id/checkout', async (req, res) => {
    const { discard } = readInput(checkOutInput, req.body ?? {});
    res.json(await visits.checkOut(res.locals.userId, readInput(uuid, req.params.id), discard));
  });
  api.get('/places/:placeId/letters', async (req, res) => {
    res.json(await letters.list(res.locals.userId, readInput(checkInInput.shape.placeId, req.params.placeId)));
  });
  api.post('/places/:placeId/letters', async (req, res) => {
    res.status(201).json(await letters.post(res.locals.userId,
      readInput(checkInInput.shape.placeId, req.params.placeId), readInput(letterPostInput, req.body)));
  });
  api.get('/me/letters', async (_req, res) => {
    res.json(await letters.mine(res.locals.userId));
  });
  api.get('/letters/:id', async (req, res) => {
    res.json(await letters.detail(res.locals.userId, readInput(uuid, req.params.id)));
  });
  api.delete('/letters/:id', async (req, res) => {
    await letters.remove(res.locals.userId, readInput(uuid, req.params.id));
    res.status(204).end();
  });
  api.get('/letters/:id/replies', async (req, res) => {
    res.json(await letters.replies(res.locals.userId, readInput(uuid, req.params.id)));
  });
  api.post('/letters/:id/replies', async (req, res) => {
    res.status(201).json(await letters.reply(res.locals.userId,
      readInput(uuid, req.params.id), readInput(letterInput, req.body)));
  });
  api.get('/candidates', async (_req, res) => {
    res.json(await connections.candidates(res.locals.userId));
  });
  api.put('/candidates/:personId/consent', async (req, res) => {
    res.json(await connections.consent(res.locals.userId, readInput(uuid, req.params.personId)));
  });
  api.get('/candidates/:personId', async (req, res) => {
    const candidate = (await connections.candidates(res.locals.userId, readInput(uuid, req.params.personId)))[0];
    if (!candidate) throw new ApiError(404, 'NOT_A_CANDIDATE');
    res.json(candidate);
  });
  api.delete('/candidates/:personId/consent', async (req, res) => {
    await connections.withdraw(res.locals.userId, readInput(uuid, req.params.personId));
    res.status(204).end();
  });
  api.get('/conversations', async (_req, res) => {
    res.json(await connections.conversations(res.locals.userId));
  });
  api.get('/conversations/:id/footprints', async (req, res) => {
    res.json(await footprints.list(res.locals.userId, readInput(uuid, req.params.id)));
  });
  api.get('/conversations/:id/footprints/:placeId/:localDate/summary', async (req, res) => {
    const card = {
      placeId: readInput(checkInInput.shape.placeId, req.params.placeId),
      localDate: readInput(z.iso.date(), req.params.localDate),
    };
    const version = readInput(z.string().regex(/^[a-f0-9]{64}$/).optional(), req.query.version);
    res.json(await footprints.summary(res.locals.userId, readInput(uuid, req.params.id), card, version));
  });
  api.get('/conversations/:id/messages', async (req, res) => {
    const before = readInput(uuid.optional(), req.query.before);
    res.json(await connections.messages(res.locals.userId, readInput(uuid, req.params.id), before));
  });
  api.post('/conversations/:id/messages', async (req, res) => {
    res.status(201).json(await connections.send(
      res.locals.userId, readInput(uuid, req.params.id), readInput(messageInput, req.body),
    ));
  });

  app.use((_req, _res) => {
    throw new ApiError(404, 'NOT_FOUND');
  });
  const handleErrors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, ...error.details } });
      return;
    }
    if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
      res.status(400).json({ error: { code: 'INVALID_INPUT' } });
      return;
    }
    console.error('ENISHI API error:', error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: { code: 'SERVER_ERROR' } });
  };
  app.use(handleErrors);
  return app;
}
