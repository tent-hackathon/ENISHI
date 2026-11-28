/**
 * L3 — GEB
 * Input: Expo の静的構成、ENISHI_ALLOW_LOCAL_HTTP と Android 地図用 API キー。
 * Output: ネイティブ地図、Android の R8 ルールとローカル HTTP の設定。
 * Pos: [L2](client/L2.md) 端末ビルド時の地図・ローカル HTTP 設定。
 * Effects/Dependencies: ビルド設定の評価時に環境変数を読み、対象のビルドだけ平文接続を許可する。
 */
module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...config.plugins,
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.ENISHI_ANDROID_GOOGLE_MAPS_API_KEY }],
    ['expo-build-properties', {
      android: {
        // Room creates WorkManager's database by reflection during Android startup.
        extraProguardRules: '-keep class androidx.work.impl.WorkDatabase_Impl { public <init>(); }',
        ...(process.env.ENISHI_ALLOW_LOCAL_HTTP === '1' ? { usesCleartextTraffic: true } : {}),
      },
    }],
  ],
});
