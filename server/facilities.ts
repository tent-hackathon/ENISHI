/**
 * L3 — GEB
 * Input: Geoapifyのサーバー用キー、検索中心、取得済み施設のプロバイダーID。
 * Output: 検証済みの周辺施設と、登録に使用する共通の地点ID・座標。
 * Pos: [L2](L2.md) 周辺施設検索と外部施設の検証境界。
 * Effects/Dependencies: Geoapifyへ通信し、短時間の検索キャッシュを保持する。APIキーや端末位置の履歴は保存しない。
 */
import { createHash } from 'node:crypto';
import { createPlaceInput, DEFAULT_PLACE_RADIUS_METERS, type NearbyFacility, type NearbyPlaces } from '../shared/contracts';
import { ApiError } from './errors';
import { distanceMeters } from './visits';

const radiusMeters = 1000;
const lifetime = 5 * 60_000;
const fields = createPlaceInput.omit({ id: true });
const categories = ['catering', 'commercial', 'education', 'entertainment', 'leisure', 'tourism', 'sport'];

export interface FacilityProvider {
  nearby(latitude: number, longitude: number): Promise<NearbyPlaces>;
  resolve(providerId: string): Promise<NearbyFacility>;
}

function text(value: unknown, limit: number) {
  if (typeof value !== 'string') return '';
  let result = '';
  for (const character of value.trim()) {
    if (result.length + character.length > limit) break;
    result += character;
  }
  return result;
}

function facility(value: unknown, requestedDetailsId?: string): NearbyFacility | null {
  if (!value || typeof value !== 'object') return null;
  const properties = (value as { properties?: Record<string, unknown> }).properties;
  if (!properties || typeof properties.place_id !== 'string' || properties.place_id.length < 2 || properties.place_id.length > 2048) return null;
  if (requestedDetailsId !== undefined && properties.feature_type !== 'details') return null;
  const name = text(properties.name, 60);
  if (!createPlaceInput.shape.name.safeParse(name).success) return null;
  const types = Array.isArray(properties.categories) ? properties.categories : [];
  const parsed = fields.safeParse({
    name, description: text(properties.address_line2 ?? properties.formatted, 200),
    kind: types.some(category => typeof category === 'string' && category.startsWith('catering')) ? 'dining' : 'culture',
    latitude: properties.lat, longitude: properties.lon, radiusMeters: DEFAULT_PLACE_RADIUS_METERS,
  });
  if (!parsed.success) return null;
  // Geoapify can return a different place_id for the details of the requested search pin.
  const providerId = requestedDetailsId ?? properties.place_id;
  const id = `geo-${createHash('sha256').update(providerId).digest('hex').slice(0, 40)}`;
  return { ...parsed.data, id, providerId };
}

export function createFacilityProvider(apiKey: string | undefined, fetcher: typeof fetch = fetch): FacilityProvider {
  const searches = new Map<string, { expires: number; result: NearbyPlaces }>();
  const facilities = new Map<string, { expires: number; place: NearbyFacility }>();
  const pending = new Map<string, Promise<NearbyPlaces>>();

  function remember(place: NearbyFacility) {
    facilities.delete(place.providerId);
    facilities.set(place.providerId, { expires: Date.now() + lifetime, place });
    while (facilities.size > 1000) facilities.delete(facilities.keys().next().value!);
    return place;
  }

  async function get(path: string, parameters: Record<string, string>) {
    if (!apiKey?.trim()) throw new ApiError(503, 'PLACES_UNAVAILABLE');
    const url = new URL(`https://api.geoapify.com/v2/${path}`);
    url.search = new URLSearchParams({ ...parameters, apiKey, lang: 'ja' }).toString();
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(8000), redirect: 'error' });
      if (!response.ok) throw new Error('Facility provider unavailable');
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object' || !Array.isArray((data as { features?: unknown }).features)) throw new Error('Invalid facility response');
      return (data as { features: unknown[] }).features;
    } catch {
      // Upstream URLs contain the API key. Return only an application error.
      throw new ApiError(503, 'PLACES_UNAVAILABLE');
    }
  }

  return {
    async nearby(latitude, longitude) {
      const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
      const cached = searches.get(key);
      if (cached && cached.expires > Date.now()) return cached.result;
      const running = pending.get(key);
      if (running) return running;
      const request = (async () => {
        const features = await get('places', {
          categories: categories.join(','), conditions: 'named', filter: `circle:${longitude},${latitude},${radiusMeters}`,
          bias: `proximity:${longitude},${latitude}`, limit: '40',
        });
        const unique = new Map<string, NearbyFacility>();
        for (const feature of features.slice(0, 40)) {
          const place = facility(feature);
          if (place && distanceMeters({ latitude, longitude }, place) <= radiusMeters) unique.set(place.id, remember(place));
        }
        const result = { places: [...unique.values()], radiusMeters };
        searches.set(key, { expires: Date.now() + lifetime, result });
        while (searches.size > 30) searches.delete(searches.keys().next().value!);
        return result;
      })();
      pending.set(key, request);
      try { return await request; } finally { pending.delete(key); }
    },
    async resolve(providerId) {
      const cached = facilities.get(providerId);
      if (cached && cached.expires > Date.now()) return cached.place;
      const features = await get('place-details', { id: providerId, features: 'details' });
      for (const feature of features) {
        const place = facility(feature, providerId);
        if (place) return remember(place);
      }
      throw new ApiError(404, 'PLACE_NOT_FOUND');
    },
  };
}
