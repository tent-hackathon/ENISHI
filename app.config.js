/**
 * L3 — GEB
 * Input: Expo の静的構成、ENISHI_ALLOW_LOCAL_HTTP と iOS・Android 地図用 API キー。
 * Output: ネイティブ地図と Android ビルドで使うプラグイン設定。
 * Pos: [L2](client/L2.md) 端末ビルド時の地図・ローカル HTTP 設定。
 * Effects/Dependencies: ビルド設定の評価時に環境変数を読み、対象のビルドだけ平文接続を許可する。
 */
module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', {
      androidGoogleMapsApiKey: process.env.ENISHI_ANDROID_GOOGLE_MAPS_API_KEY,
      iosGoogleMapsApiKey: process.env.ENISHI_IOS_GOOGLE_MAPS_API_KEY,
    }],
    ...(process.env.ENISHI_ALLOW_LOCAL_HTTP === '1'
      ? [['expo-build-properties', { android: { usesCleartextTraffic: true } }]]
      : []),
  ],
});
