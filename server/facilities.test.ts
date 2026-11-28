/**
 * L3 — GEB
 * Input: 独立したDB・二人の利用者とGeoapify形式の検証用応答。
 * Output: 施設検索、共通ID、信頼済み座標、200m境界とすれ違い集計の検証。
 * Pos: [L2](L2.md) 外部施設から実際の滞在までの統合テスト。
 * Effects/Dependencies: 外部通信を差し替え、ローカルHTTPリスナーとPGliteを開閉する。
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { ErrorResponse, NearbyPlaces, Place, Session, Visit } from '../shared/contracts';
import { createApp } from './app';
import { openLocalDatabase } from './db';
import { createFacilityProvider } from './facilities';

const providerId = 'synthetic-geoapify-facility-id-'.repeat(4);
const feature = {
  type: 'Feature', geometry: { type: 'Point', coordinates: [135.783, 35.05] },
  properties: { place_id: providerId, name: '検証カフェ', lat: 35.05, lon: 135.783,
    address_line2: '検証用の住所', categories: ['catering.cafe'] },
};

test('Geoapify validates data, coalesces searches, recovers errors and keeps keys server-side', async () => {
  let calls = 0;
  const provider = createFacilityProvider('server-only-test-key', async (input) => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://api.geoapify.com');
    assert.equal(url.searchParams.get('apiKey'), 'server-only-test-key');
    assert.equal(url.searchParams.get('lang'), 'ja');
    if (url.pathname === '/v2/places') {
      assert.equal(url.searchParams.get('filter'), 'circle:135.783,35.05,1000');
      assert.equal(url.searchParams.get('conditions'), 'named');
      assert.equal(url.searchParams.get('limit'), '40');
    }
    return Response.json({ features: [feature, feature,
      { properties: { ...feature.properties, name: '' } },
      { properties: { ...feature.properties, lat: 95 } },
      { properties: { ...feature.properties, place_id: 'out-of-range', lat: 36 } },
      { properties: { ...feature.properties, name: '\u0000' } },
    ] });
  });
  const [a, b] = await Promise.all([provider.nearby(35.05, 135.783), provider.nearby(35.05, 135.783)]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  assert.equal(a.places.length, 1);
  assert.equal(a.places[0].radiusMeters, 200);
  assert.match(a.places[0].id, /^geo-[a-f0-9]{40}$/);
  assert(!JSON.stringify(a).includes('server-only-test-key'));
  assert.deepEqual(await provider.resolve(providerId), a.places[0]);
  assert.equal(calls, 1);
  await assert.rejects(createFacilityProvider(undefined).nearby(35, 135), { status: 503, code: 'PLACES_UNAVAILABLE' });
  let fail = true;
  const retry = createFacilityProvider('test-key', async () => fail ? new Response('', { status: 429 }) : Response.json({ features: [feature] }));
  await assert.rejects(retry.nearby(35.05, 135.783), { status: 503, code: 'PLACES_UNAVAILABLE' });
  fail = false;
  assert.equal((await retry.nearby(35.05, 135.783)).places.length, 1);
});

test('a cold details lookup keeps the search pin ID when Geoapify returns an alias', async () => {
  const search = createFacilityProvider('test-key', async () => Response.json({ features: [feature] }));
  const [pin] = (await search.nearby(35.05, 135.783)).places;
  assert.equal(pin.id, `geo-${createHash('sha256').update(providerId).digest('hex').slice(0, 40)}`);

  const details = { ...feature.properties, feature_type: 'details', place_id: 'another-id-for-the-same-place' };
  const building = { ...feature.properties, feature_type: 'building', name: '別の建物' };
  let calls = 0;
  const restarted = createFacilityProvider('test-key', async input => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.pathname, '/v2/place-details');
    assert.equal(url.searchParams.get('id'), pin.providerId);
    assert.equal(url.searchParams.get('features'), 'details');
    return Response.json({ features: [{ properties: building }, { properties: details }] });
  });
  assert.deepEqual(await restarted.resolve(pin.providerId), pin);
  assert.deepEqual(await restarted.resolve(pin.providerId), pin);
  assert.equal(calls, 1);

  const minimal = createFacilityProvider('test-key', async () => Response.json({ features: [{ properties: {
    feature_type: 'details', place_id: details.place_id, name: pin.name, lat: pin.latitude, lon: pin.longitude,
  } }] }));
  assert.deepEqual(await minimal.resolve(pin.providerId), { ...pin, description: '', kind: 'culture' });

  const invalid = createFacilityProvider('test-key', async () => Response.json({
    features: [{ properties: building }, { properties: { ...details, lat: null } }],
  }));
  await assert.rejects(invalid.resolve(pin.providerId), { status: 404, code: 'PLACE_NOT_FOUND' });
});

test('two users select one facility, check in within 200m and share an encounter', async context => {
  const db = await openLocalDatabase('memory://');
  let now = new Date('2031-06-01T03:00:00Z');
  const provider = createFacilityProvider('test-key', async () => Response.json({ features: [feature] }));
  const server = createApp({ db, facilityProvider: provider, clock: () => now }).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  context.after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); await db.close(); });
  const address = server.address();
  assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  async function request<T>(path: string, method = 'GET', session?: Session, body?: object, status = 200): Promise<T> {
    const response = await fetch(`${base}${path}`, {
      method, headers: { ...(session ? { Authorization: `Bearer ${session.accessToken}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  const users = await Promise.all(['a', 'b'].map(async name => {
    const session = await request<Session>('/v1/auth/signup', 'POST', undefined,
      { email: `${name}@facility.example.test`, password: 'FacilityTestOnly2026' }, 201);
    await request('/v1/me', 'PUT', session, { nickname: name, bio: '' });
    return session;
  }));
  const [a, b] = users;
  await request('/v1/places/nearby?latitude=35&longitude=135', 'GET', undefined, undefined, 401);
  for (const query of ['latitude=&longitude=135', 'latitude=91&longitude=135', 'latitude=35', 'latitude=NaN&longitude=135']) {
    await request(`/v1/places/nearby?${query}`, 'GET', a, undefined, 400);
  }
  const center = { latitude: 35.05, longitude: 135.783 };
  await request('/v1/places/nearby', 'POST', undefined, center, 401);
  await request('/v1/places/nearby', 'POST', a, { ...center, longitude: 181 }, 400);
  const nearby = await request<NearbyPlaces>('/v1/places/nearby', 'POST', a, center);
  assert.deepEqual(await request<NearbyPlaces>('/v1/places/nearby?latitude=35.05&longitude=135.783', 'GET', a), nearby);
  const [first, second] = await Promise.all(users.map(user => request<Place>('/v1/places/from-facility', 'POST', user,
    { providerId, latitude: 0, longitude: 0, name: 'untrusted', radiusMeters: 999 }, 201)));
  assert.deepEqual(first, second);
  assert.equal(first.id, nearby.places[0].id);
  assert.equal(first.latitude, 35.05);
  assert.equal(first.name, '検証カフェ');
  assert.equal(first.radiusMeters, 200);
  assert.equal((await request<Place[]>('/v1/places', 'GET', b)).filter(place => place.id === first.id).length, 1);
  await request('/v1/places', 'POST', a, { ...first, name: 'untrusted manual copy' }, 400);
  const storedDescription = '前回の登録時の住所';
  await db.query('update public.enishi_places set description = $2 where id = $1', [first.id, storedDescription]);
  const reimported = await request<Place>('/v1/places/from-facility', 'POST', a, { providerId }, 201);
  assert.deepEqual(reimported, { ...first, description: storedDescription });
  const visitInput = (meters: number) => ({ id: randomUUID(), placeId: first.id,
    latitude: first.latitude + meters / 6_371_008.8 * 180 / Math.PI, longitude: first.longitude });
  const outside = await request<ErrorResponse>('/v1/visits', 'POST', a, visitInput(200.01), 422);
  assert.equal(outside.error.code, 'TOO_FAR');
  assert.equal(outside.error.radiusMeters, 200);
  const visits = await Promise.all(users.map(user => request<Visit>('/v1/visits', 'POST', user, visitInput(199.99), 201)));
  now = new Date(now.getTime() + 300_000);
  await request(`/v1/visits/${visits[0].id}/checkout`, 'PUT', a);
  await request(`/v1/visits/${visits[1].id}/checkout`, 'PUT', b);
  assert.deepEqual(await db.query('select place_id from public.enishi_encounters'), [{ place_id: first.id }]);
  const missing = createFacilityProvider('test-key', async () => Response.json({ features: [] }));
  await assert.rejects(missing.resolve('unknown-id'), { status: 404, code: 'PLACE_NOT_FOUND' });
  for (let count = 0; count < 19; count++) {
    await request('/v1/places/nearby?latitude=35.05&longitude=135.783', 'GET', b);
  }
  const limited = await request<ErrorResponse>('/v1/places/nearby?latitude=35.05&longitude=135.783', 'GET', b, undefined, 429);
  assert.equal(limited.error.code, 'RATE_LIMIT');
});
