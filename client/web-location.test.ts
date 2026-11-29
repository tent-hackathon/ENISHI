/**
 * L3 — GEB
 * Input: ブラウザーの測位コールバック・時計・取り消し操作を模した入力。
 * Output: 有効な測位の採用、再取得、期限・権限エラー、取り消し後の停止を検証する。
 * Pos: [L2](L2.md) Web の手動測位を対象にした回帰テスト。
 * Effects/Dependencies: 各テスト内だけで位置情報 API と時計を差し替える。
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { getFreshWebPosition, positionProblem } from './location';

function simulateBrowser(context: TestContext) {
  context.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.UTC(2030, 0, 1) });
  const requests: Parameters<Geolocation['getCurrentPosition']>[] = [];
  const original = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition(...args: Parameters<Geolocation['getCurrentPosition']>) {
        requests.push(args);
      },
    },
  });
  context.after(() => {
    if (original) Object.defineProperty(navigator, 'geolocation', original);
    else Reflect.deleteProperty(navigator, 'geolocation');
  });
  return requests;
}

function reading(accuracy: number, age = 0): GeolocationPosition {
  const coords = {
    latitude: 35, longitude: 135, accuracy, altitude: null, altitudeAccuracy: null,
    heading: null, speed: null, toJSON: () => ({ latitude: 35, longitude: 135, accuracy }),
  };
  const timestamp = Date.now() - age;
  return { coords, timestamp, toJSON: () => ({ coords, timestamp }) };
}

function locationError(code: number): GeolocationPositionError {
  return { code, message: 'Browser geolocation error', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
}

test('web location retries fixes over 100 m and accepts 100 m accuracy at three seconds old', async context => {
  const requests = simulateBrowser(context);
  const result = getFreshWebPosition(new AbortController().signal);
  assert.equal(requests.length, 1);
  assert.equal(requests[0][2]?.enableHighAccuracy, true);
  assert.equal(requests[0][2]?.maximumAge, 0);
  context.mock.timers.tick(2_500);
  assert.equal(requests.length, 1, 'do not overlap pending requests');
  requests[0][0](reading(100.01));
  context.mock.timers.tick(1_999);
  assert.equal(requests.length, 1);
  context.mock.timers.tick(1);
  requests[1][0](reading(20, 3_001));
  context.mock.timers.tick(2_000);
  requests[2][0](reading(NaN));
  context.mock.timers.tick(2_000);
  const usable = reading(100, 3_000);
  requests[3][0](usable);
  assert.deepEqual(await result, usable.coords);
  context.mock.timers.tick(20_000);
  assert.equal(requests.length, 4, 'stop requesting fixes after success');
});

test('a 63 m fix is usable on the web while native location still requires 40 m accuracy', async context => {
  const requests = simulateBrowser(context);
  const result = getFreshWebPosition(new AbortController().signal);
  const reported = reading(63);
  requests[0][0](reported);
  assert.deepEqual(await result, reported.coords);
  assert.equal(positionProblem(reported, 'web'), null);
  assert.match(positionProblem(reported, 'native') ?? '', /40\s*m/);
  assert.equal(positionProblem(reading(40), 'native'), null);
  assert.match(positionProblem(reading(40.01), 'native') ?? '', /40\s*m/);
  assert.equal(positionProblem(reading(100), 'web'), null);
  assert.match(positionProblem(reading(100.01), 'web') ?? '', /100\s*m/);
});

test('a transient device failure recovers in the same location request', async context => {
  const requests = simulateBrowser(context);
  const result = getFreshWebPosition(new AbortController().signal);
  requests[0][1]?.(locationError(2));
  context.mock.timers.tick(2_000);
  const usable = reading(15);
  requests[1][0](usable);
  assert.deepEqual(await result, usable.coords);
});

test('permission denial is immediate and a new request can recover', async context => {
  const requests = simulateBrowser(context);
  const result = getFreshWebPosition(new AbortController().signal);
  requests[0][1]?.(locationError(1));
  await assert.rejects(result, /許可/);
  context.mock.timers.tick(20_000);
  assert.equal(requests.length, 1);
  const retry = getFreshWebPosition(new AbortController().signal);
  const usable = reading(39);
  requests[1][0](usable);
  assert.deepEqual(await retry, usable.coords);
});

test('coarse readings share a single 20-second deadline and report insufficient accuracy', async context => {
  const requests = simulateBrowser(context);
  const result = getFreshWebPosition(new AbortController().signal);
  for (let second = 0; second < 18; second += 2) {
    requests[second / 2][0](reading(125));
    context.mock.timers.tick(2_000);
  }
  assert.equal(requests.length, 10);
  context.mock.timers.tick(1_999);
  const pending = Symbol('pending');
  assert.equal(await Promise.race([result, Promise.resolve(pending)]), pending);
  context.mock.timers.tick(1);
  await assert.rejects(result, (error: Error) => {
    assert.match(error.message, /位置精度/);
    assert.match(error.message, /125\s*m/);
    assert.match(error.message, /100\s*m/);
    return true;
  });
  requests[9][0](reading(10));
  context.mock.timers.tick(20_000);
  assert.equal(requests.length, 10);
});

test('a silent browser times out even if it never calls either callback', async context => {
  const requests = simulateBrowser(context);
  const result = getFreshWebPosition(new AbortController().signal);
  context.mock.timers.tick(20_000);
  await assert.rejects(result, /タイムアウト|時間/);
  assert.equal(requests.length, 1);
});

test('a stale fix and an unavailable device report distinct causes at the deadline', async context => {
  const requests = simulateBrowser(context);
  const stale = getFreshWebPosition(new AbortController().signal);
  requests[0][0](reading(10, 4_000));
  context.mock.timers.tick(2_000);
  context.mock.timers.tick(18_000);
  await assert.rejects(stale, /古い/);
  const unavailable = getFreshWebPosition(new AbortController().signal);
  requests.at(-1)![1]?.(locationError(2));
  context.mock.timers.tick(2_000);
  context.mock.timers.tick(18_000);
  await assert.rejects(unavailable, /現在地を特定できません/);
});

test('aborting a pending browser fix or a scheduled retry stops further requests', async context => {
  const requests = simulateBrowser(context);
  const alreadyClosed = new AbortController();
  alreadyClosed.abort();
  await assert.rejects(getFreshWebPosition(alreadyClosed.signal), /中止/);
  assert.equal(requests.length, 0);

  const pending = new AbortController();
  const first = getFreshWebPosition(pending.signal);
  pending.abort();
  await assert.rejects(first, /中止/);
  requests[0][0](reading(125));
  context.mock.timers.tick(20_000);
  assert.equal(requests.length, 1);

  const waiting = new AbortController();
  const second = getFreshWebPosition(waiting.signal);
  requests[1][0](reading(125));
  waiting.abort();
  await assert.rejects(second, /中止/);
  context.mock.timers.tick(20_000);
  assert.equal(requests.length, 2);
});
