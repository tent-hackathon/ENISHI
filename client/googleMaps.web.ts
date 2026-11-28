/**
 * L3 — GEB
 * Input: Web ビルド時の Google Maps JavaScript API キー、認証失敗の購読。
 * Output: 共有する maps・marker ライブラリの読み込み結果。
 * Pos: [L2](L2.md) Web 地図の外部 SDK 読み込み。
 * Effects/Dependencies: Google 公式ローダーで SDK を一度だけ設定する。ネットワーク失敗は再試行でき、認証失敗は購読中の画面へ通知する。
 */
/// <reference types="google.maps" />
import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

export const googleMapsConfigured = !!process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
let configured = false;
let authenticationFailed = false;
const authListeners = new Set<() => void>();

export function subscribeToGoogleMapsAuthFailure(listener: () => void) {
  authListeners.add(listener);
  if (authenticationFailed) listener();
  return () => { authListeners.delete(listener); };
}

export function loadGoogleMaps() {
  if (!configured) {
    const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
    if (!key) return Promise.reject(new Error('Google Maps key is not configured'));
    const target = window as Window & { gm_authFailure?: () => void };
    const previous = target.gm_authFailure;
    target.gm_authFailure = () => {
      authenticationFailed = true;
      for (const listener of authListeners) listener();
      previous?.();
    };
    setOptions({ key, v: 'quarterly', language: 'ja', region: 'JP' });
    configured = true;
  }
  return Promise.all([importLibrary('maps'), importLibrary('marker')]);
}
