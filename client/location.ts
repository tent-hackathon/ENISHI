/**
 * L3 — GEB
 * Input: 端末の測位結果、ブラウザーの Geolocation API、画面操作の中止通知。
 * Output: 測位結果の判定、または Web で取得した新しい座標と失敗の理由。
 * Pos: [L2](L2.md) チェックイン画面の位置精度の判定と Web の再測位。
 * Effects/Dependencies: Web で現在地を取得し、完了または画面離脱時にタイマーを解除する。
 */
export const locationTimeout = 20_000;
export const maxPositionAge = 3_000;
export const maxAccuracyMeters = { web: 100, native: 40 } as const;
const webRetryInterval = 2_000;

export type Position = {
  coords: { latitude: number; longitude: number; accuracy: number | null };
  timestamp: number;
};

export function positionProblem({ coords, timestamp }: Position, platform: keyof typeof maxAccuracyMeters): string | null {
  const { latitude, longitude, accuracy } = coords;
  const age = Date.now() - timestamp;
  const requiredAccuracy = maxAccuracyMeters[platform];
  if (!Number.isFinite(timestamp) || age < 0) return '端末の測位時刻が正しくありません。端末の時刻設定を確認してください。';
  if (age > maxPositionAge) return '位置情報が古いため使用できません。もう一度、現在地を取得してください。';
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return '端末から有効な座標を取得できませんでした。位置情報の設定を確認してください。';
  }
  if (accuracy === null || !Number.isFinite(accuracy) || accuracy < 0) {
    return '端末から位置精度を取得できませんでした。正確な位置情報を有効にしてお試しください。';
  }
  if (accuracy > requiredAccuracy) {
    return `端末の位置精度は約 ${Math.ceil(accuracy)} m です。${requiredAccuracy} m 以内の精度が必要です。窓際や屋外でお試しください。`;
  }
  return null;
}

export async function getFreshWebPosition(signal: AbortSignal): Promise<GeolocationCoordinates> {
  const geolocation = globalThis.navigator?.geolocation;
  if (globalThis.isSecureContext === false) throw new Error('位置情報を使うには、HTTPS のページを開いてください。');
  if (!geolocation) throw new Error('このブラウザーでは位置情報を利用できません。Safari または Chrome で開いてください。');

  return new Promise((resolve, reject) => {
    const deadline = Date.now() + locationTimeout;
    let lastProblem = '現在地の取得がタイムアウトしました。窓際や屋外でもう一度お試しください。';
    let finished = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const deadlineTimer = setTimeout(() => fail(lastProblem), locationTimeout);

    function stop() {
      finished = true;
      clearTimeout(deadlineTimer);
      clearTimeout(retryTimer);
      signal.removeEventListener('abort', abort);
    }

    function fail(message: string) {
      if (finished) return;
      stop();
      reject(new Error(message));
    }

    function abort() {
      fail('現在地の取得を中止しました。');
    }

    function requestPosition() {
      const remaining = deadline - Date.now();
      if (finished) return;
      if (remaining <= 0) return fail(lastProblem);
      try {
        geolocation.getCurrentPosition(position => {
          if (finished) return;
          if (Date.now() >= deadline) return fail(lastProblem);
          const problem = positionProblem(position, 'web');
          if (problem) {
            lastProblem = problem;
            retryTimer = setTimeout(requestPosition, webRetryInterval);
            return;
          }
          stop();
          resolve(position.coords);
        }, error => {
          if (finished) return;
          if (error.code === 1) return fail('このサイトの位置情報の利用を許可してください。端末とブラウザーの設定を確認してください。');
          if (error.code === 2) lastProblem = '端末が現在地を特定できません。位置情報がオンか確認し、窓際や屋外でお試しください。';
          retryTimer = setTimeout(requestPosition, webRetryInterval);
        }, { enableHighAccuracy: true, maximumAge: 0, timeout: remaining });
      } catch {
        fail('ブラウザーが位置情報の取得を開始できませんでした。このサイトの位置情報の設定を確認してください。');
      }
    }

    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    requestPosition();
  });
}
