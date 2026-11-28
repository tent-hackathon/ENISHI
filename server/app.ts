/**
 * L3 — GEB
 * Input: HTTP 要求、DB、認証プロバイダー、時計、許可する配信元。
 * Output: 照合済みの本人に対応する API 応答。
 * Pos: [L2](L2.md) Express の入力検証・認証・業務ルーティング。
 * Effects/Dependencies: プロフィールを読み書きし、地点・滞在・会話・置き手紙・足跡とその要約の操作を各サービスに渡す。
 */
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import {
  checkInInput, checkOutInput, createPlaceInput, credentialsInput, importFacilityInput, letterInput,
  messageInput, nearbyPlacesInput, nearbyPlacesQuery, privateDisclosure, profileInput, uuid, type Profile,
} from '../shared/contracts';
import { createLocalAuth, type Auth } from './auth';
import { createConnections } from './connections';
import { createFootprints } from './footprints';
import type { SummarizeLetters } from './footprint-summaries';
import type { Database } from './db';
import { ApiError } from './errors';
import { createVisits } from './visits';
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

  api.get('/me', async (_req, res) => {
    const userId: string = res.locals.userId;
    const [profile] = await db.query<Profile>('select nickname, bio, disclosure from public.enishi_profiles where user_id = $1', [userId]);
    res.json({ userId, profile: profile ?? null });
  });
  api.put('/me', async (req, res) => {
    const userId: string = res.locals.userId;
    const profile = readInput(profileInput, req.body);
    const [saved] = await db.query<Profile>(`
      insert into public.enishi_profiles(user_id, nickname, bio, disclosure)
      values ($1, $2, $3, $4::jsonb || $5::jsonb)
      on conflict (user_id) do update set nickname = excluded.nickname, bio = excluded.bio,
        disclosure = enishi_profiles.disclosure || $5::jsonb
      returning nickname, bio, disclosure
    `, [userId, profile.nickname, profile.bio, JSON.stringify(privateDisclosure), JSON.stringify(profile.disclosure ?? {})]);
    res.json({ userId, profile: saved });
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
      readInput(checkInInput.shape.placeId, req.params.placeId), readInput(letterInput, req.body)));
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
  api.get('/candidates', async (req, res) => {
    res.json(await connections.candidates(res.locals.userId, req.query.staged === '1'));
  });
  api.put('/candidates/:personId/consent', async (req, res) => {
    res.json(await connections.consent(res.locals.userId, readInput(uuid, req.params.personId)));
  });
  api.put('/candidates/:personId/block', async (req, res) => {
    await connections.block(res.locals.userId, readInput(uuid, req.params.personId));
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
