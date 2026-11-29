/**
 * L3 — GEB
 * Input: 模擬測位アダプター、制御した時計、中断要求。
 * Output: 精度境界、エラー分類、監視とタイマー解除の検証結果。
 * Pos: [L2](L2.md) Web・ネイティブ共通の測位回帰テスト。
 * Effects/Dependencies: node:test の時計とモックを利用。実端末の位置情報は取得しない。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isValidPosition, locationFailure, locationMessages, logLocationError, positionIssue, waitForPosition,
  type Position, type PositionSource,
} from './location';

const diagnostics = { platform: 'web', development: false };
const position = (accuracy: number | null = 20, age = 0): Position => ({
  coords: { latitude: 35, longitude: 135, accuracy }, timestamp: Date.now() - age,
});
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
function sourceHarness(asyncWatch = false) {
  let accept!: (value: Position) => void;
  let fail!: (reason: unknown) => void;
  let removed = 0;
  const source: PositionSource = {
    watch(onPosition, onError) {
      accept = onPosition; fail = onError;
      const remove = () => { removed++; };
      return asyncWatch ? Promise.resolve(remove) : remove;
    },
  };
  return { source, accept: (value: Position) => accept(value), fail: (reason: unknown) => fail(reason), removed: () => removed };
}
test('manual accepts 20–50m and 10s; automatic retains 20m and 3s', () => {
  for (const accuracy of [0, 20, 20.01, 50]) assert.equal(positionIssue(position(accuracy)), null);
  for (const accuracy of [null, -1, NaN, Infinity, 50.01]) assert.equal(positionIssue(position(accuracy)), 'accuracy');
  assert.equal(positionIssue(position(20, 10_000)), null);
  assert.equal(positionIssue(position(20, 10_001)), 'stale');
  assert.equal(positionIssue(position(20, -1)), 'invalid_timestamp');
  assert.equal(positionIssue({ ...position(), coords: { ...position().coords, latitude: 91 } }), 'invalid_coordinates');
  assert.equal(positionIssue(position(20, 3_000), true), null);
  assert.equal(positionIssue(position(20, 3_001), true), 'stale');
  assert.equal(positionIssue(position(20.01), true), 'accuracy');
});
for (const platform of ['web', 'ios', 'android']) {
  test(`${platform}: poor accuracy retries until improvement; success stops watch and timers`, async context => {
    context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100_000 });
    const h = sourceHarness(platform !== 'web');
    let polls = 0;
    if (platform !== 'web') h.source.lastKnown = async () => { polls++; return null; };
    const controller = new AbortController();
    const removeListener = context.mock.method(controller.signal, 'removeEventListener');
    const clearTimer = context.mock.method(globalThis, 'clearTimeout');
    let settled = false;
    const result = waitForPosition(h.source, controller.signal, { ...diagnostics, platform });
    void result.then(() => { settled = true; });
    await flush();
    h.accept(position(80));
    context.mock.timers.tick(29_000); await flush();
    assert.equal(settled, false);
    h.accept(position(50));
    assert.deepEqual(await result, position(50).coords);
    assert.equal(h.removed(), 1);
    assert(removeListener.mock.callCount() > 0);
    assert(clearTimer.mock.callCount() >= 2);
    const previousPolls = polls;
    context.mock.timers.tick(60_000); await flush();
    assert.equal(polls, previousPolls);
    controller.abort(); h.accept(position());
    assert.equal(h.removed(), 1);
  });
}
for (const mode of ['timeout', 'accuracy', 'unavailable', 'permission', 'aborted'] as const) {
  test(`${mode}: correct message and cleanup`, async context => {
    context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100_000 });
    const h = sourceHarness();
    const controller = new AbortController();
    const result = waitForPosition(h.source, controller.signal, diagnostics);
    const rejected = assert.rejects(result, { message: locationMessages[mode] });
    await flush();
    if (mode === 'accuracy') h.accept(position(51));
    if (mode === 'unavailable') h.fail({ code: 2, message: 'unavailable' });
    if (mode === 'permission') h.fail({ code: 1, message: 'denied' });
    if (mode === 'aborted') controller.abort();
    if (mode !== 'permission' && mode !== 'aborted') {
      context.mock.timers.tick(29_999); await flush(); assert.equal(h.removed(), 0);
      context.mock.timers.tick(1);
    }
    await rejected;
    assert.equal(h.removed(), 1);
    context.mock.timers.tick(60_000); controller.abort();
    assert.equal(h.removed(), 1);
  });
}
test('late native subscription and cached lookup are cleaned after cancellation', async context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100_000 });
  let finishWatch!: (remove: () => void) => void;
  let finishRead!: (value: Position) => void;
  let removed = 0, reads = 0;
  const source: PositionSource = {
    watch: () => new Promise(resolve => { finishWatch = resolve; }),
    lastKnown: () => { reads++; return new Promise(resolve => { finishRead = resolve; }); },
  };
  const controller = new AbortController();
  const result = waitForPosition(source, controller.signal, diagnostics);
  const rejected = assert.rejects(result, { message: locationMessages.aborted });
  controller.abort(); await rejected;
  finishWatch(() => { removed++; }); finishRead(position()); await flush();
  context.mock.timers.tick(60_000); await flush();
  assert.equal(removed, 1); assert.equal(reads, 1);
});
test('native cached fix can succeed despite temporary watch failure', async context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100_000 });
  let reads = 0;
  const result = waitForPosition({
    watch: async () => { throw new Error('temporarily unavailable'); },
    lastKnown: async () => ++reads === 1 ? null : position(40, 8_000),
  }, new AbortController().signal, diagnostics);
  await flush(); context.mock.timers.tick(1_000); await flush();
  assert.deepEqual(await result, position(40).coords);
  context.mock.timers.tick(60_000); await flush(); assert.equal(reads, 2);
});
test('already aborted requests do not start a watch; synchronous permission errors remove late handles', async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(waitForPosition({ watch() { assert.fail('must not start'); } }, controller.signal, diagnostics), { code: 'aborted' });
  let removed = 0;
  await assert.rejects(waitForPosition({ watch(_accept, fail) {
    fail({ code: 1 }); return () => { removed++; };
  } }, new AbortController().signal, diagnostics), { code: 'permission' });
  await flush(); assert.equal(removed, 1);
});
test('development diagnostics are sanitized and production is silent', context => {
  const debug = context.mock.method(console, 'debug', () => {});
  const raw = { code: 'E_LOCATION_UNAUTHORIZED', message: 'permission denied latitude=35 longitude=135' };
  assert.equal(locationFailure(raw).code, 'permission');
  assert.equal(locationFailure({ code: 3 }).code, 'timeout');
  isValidPosition(position(70), false, diagnostics); logLocationError(raw, diagnostics);
  assert.equal(debug.mock.callCount(), 0);
  isValidPosition(position(70), false, { ...diagnostics, development: true });
  logLocationError(raw, { ...diagnostics, development: true });
  const data = debug.mock.calls.map(call => call.arguments[1]);
  assert.equal(data[0].valid, false); assert.equal(data[0].reason, 'accuracy');
  assert.equal(data[0].accuracy, 70); assert.equal(data[0].platform, 'web');
  assert.equal(data[1].code, 'permission');
  assert(!JSON.stringify(data).includes('latitude')); assert(!JSON.stringify(data).includes('longitude'));
});
