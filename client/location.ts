/**
 * L3 — GEB
 * Input: Web/Expo の測位アダプター、中断シグナル、実行環境。
 * Output: 有効な手動取得座標、原因別エラー、自動判定用の検証結果。
 * Pos: [L2](L2.md) 測位の品質条件と有限時間の監視管理。
 * Effects/Dependencies: 監視・再取得タイマーを終了時に解除。開発ログは座標や生のエラーを含めない。
 */
export const locationTimeout = 30_000;
export const maxPositionAge = 10_000;
// 暫定値。実機で調整する場合も自動判定の20 mは変更しない。
export const requiredAccuracy = 50;
export const automaticRequiredAccuracy = 20;
export const automaticMaxPositionAge = 3_000;
export const locationRefreshInterval = 1_000;
export type Coordinates = { latitude: number; longitude: number; accuracy: number | null };
export type Position = { coords: Coordinates; timestamp: number };
export const locationMessages = {
  permission: '端末またはブラウザの設定から位置情報の利用を許可してください。',
  accuracy: '現在地を正確に取得できません。屋外や窓の近くで再度お試しください。',
  timeout: '現在地の取得に時間がかかっています。もう一度お試しください。',
  unavailable: '端末の位置情報設定や接続環境を確認してください。',
  aborted: '位置情報の取得を中断しました。',
};
type Failure = keyof typeof locationMessages;
export class LocationFailure extends Error {
  constructor(public code: Failure) { super(locationMessages[code]); }
}
export function positionIssue(position: Position, automatic = false, now = Date.now()) {
  const age = now - position.timestamp;
  const { latitude, longitude, accuracy } = position.coords;
  if (!Number.isFinite(position.timestamp) || age < 0) return 'invalid_timestamp';
  if (age > (automatic ? automaticMaxPositionAge : maxPositionAge)) return 'stale';
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return 'invalid_coordinates';
  if (accuracy === null || !Number.isFinite(accuracy) || accuracy < 0
    || accuracy > (automatic ? automaticRequiredAccuracy : requiredAccuracy)) return 'accuracy';
  return null;
}
// Provider messages may contain coordinates. Only known error categories are logged.
export function locationFailure(reason: unknown): LocationFailure {
  if (reason instanceof LocationFailure) return reason;
  const error = reason as { code?: unknown; message?: unknown } | null;
  const code = error?.code;
  const description = `${typeof code === 'string' ? code : ''} ${typeof reason === 'string' ? reason : typeof error?.message === 'string' ? error.message : ''}`;
  if (code === 1 || /permission|unauthorized|denied/i.test(description)) return new LocationFailure('permission');
  if (code === 3 || /timeout|timed out/i.test(description)) return new LocationFailure('timeout');
  return new LocationFailure('unavailable');
}
export interface LocationDiagnostics { platform: string; development: boolean }
export function logLocationError(reason: unknown, diagnostics: LocationDiagnostics) {
  const failure = locationFailure(reason);
  if (diagnostics.development) console.debug('[location]', {
    platform: diagnostics.platform, code: failure.code, message: failure.message,
  });
  return failure;
}
export function isValidPosition(position: Position, automatic: boolean, diagnostics: LocationDiagnostics) {
  const now = Date.now();
  const issue = positionIssue(position, automatic, now);
  if (diagnostics.development) console.debug('[location]', {
    platform: diagnostics.platform, automatic, accuracy: position.coords.accuracy,
    ageMs: now - position.timestamp, valid: issue === null, reason: issue,
  });
  return issue === null;
}
export interface PositionSource {
  watch(accept: (position: Position) => void, fail: (reason: unknown) => void): (() => void) | Promise<() => void>;
  lastKnown?: () => Promise<Position | null>;
}
export function waitForPosition(source: PositionSource, signal: AbortSignal, diagnostics: LocationDiagnostics): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let removeWatch: (() => void) | undefined;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let sawAccuracyFailure = false;
    let lastFailure: LocationFailure | undefined;
    function stop() {
      if (finished) return false;
      finished = true;
      clearTimeout(deadline);
      clearTimeout(pollTimer);
      signal.removeEventListener('abort', abort);
      removeWatch?.();
      return true;
    }
    function fail(reason: Failure) {
      if (stop()) reject(logLocationError(new LocationFailure(reason), diagnostics));
    }
    function abort() { fail('aborted'); }
    function accept(position: Position) {
      if (finished) return;
      if (isValidPosition(position, false, diagnostics)) {
        if (stop()) resolve(position.coords);
      } else if (positionIssue(position) === 'accuracy') sawAccuracyFailure = true;
    }
    function onError(reason: unknown) {
      if (finished) return;
      lastFailure = logLocationError(reason, diagnostics);
      if (lastFailure.code === 'permission') fail('permission');
    }
    async function poll() {
      if (finished || !source.lastKnown) return;
      try {
        const position = await source.lastKnown();
        if (position) accept(position);
      } catch (reason) { onError(reason); }
      if (!finished) pollTimer = setTimeout(() => { void poll(); }, locationRefreshInterval);
    }
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, { once: true });
    deadline = setTimeout(() => fail(sawAccuracyFailure ? 'accuracy' : lastFailure?.code === 'unavailable' ? 'unavailable' : 'timeout'), locationTimeout);
    try {
      const watch = source.watch(accept, onError);
      void Promise.resolve(watch).then(remove => {
        if (finished) remove();
        else removeWatch = remove;
      }, onError);
    } catch (reason) { onError(reason); }
    void poll();
  });
}
