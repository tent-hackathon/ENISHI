# ENISHI（縁）

ENISHI は、同じスポットで何度も居合わせた人が、互いに「話してみたい」と思ったときに会話を始められるアプリです。スマートフォンが主な利用端末で、PC のブラウザーでも同じ画面を操作できます。

[PC で試す](#pc-で動かす) · [Android テスト版を使う](#android-テスト版を使う) · [開発資料](#開発資料) · [中文快速开始](./README.zh-CN.md)

## 11 月 28・29 日に会場で使う

[ブラウザーで ENISHI を開く](https://desktop-63kmdde.tailfe88c7.ts.net/) · [Android APK をダウンロード](https://desktop-63kmdde.tailfe88c7.ts.net/downloads/ENISHI.apk) · [GitHub Release](https://github.com/tent-hackathon/ENISHI/releases/tag/v1.0.1-hackathon)

ブラウザーはリンクを開き、Android は APK をインストールして **ENISHI** を開きます。各自のアカウントでログインすると、同じサーバーに登録されたスポットを確認できます。大会サーバーは日本時間 11 月 30 日 00:00 に終了します。

開発中の画面を試す場合は、依存関係の導入後に `npm run web`、または対応する Expo Go で `npm start -- --go` の QR を開きます。大会中は API の指定を省略できます。以前の `.env.local` やシェルに `EXPO_PUBLIC_API_URL` を設定している場合は、その値が優先されます。自分の API を使う手順は以下のとおりです。

## PC で動かす

Node.js 22.13 以上を用意し、リポジトリをクローンします。

```sh
git clone https://github.com/tent-hackathon/ENISHI.git
cd ENISHI
npm ci
npm run api
```

自分の API を使う場合は `.env.local` に `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000` を設定します。もう一つのターミナルで同じディレクトリを開き、`npm run web` を実行します。画面は [localhost:8081](http://localhost:8081)、API の起動確認は [localhost:4000/health](http://localhost:4000/health) です。初期設定では Supabase のアカウントは不要です。ローカルの認証を使い、データは PGlite で `.data/postgres` に保存します。

**二人で試すには**、通常ウィンドウとシークレットウィンドウで別々のアカウントを登録します。各ウィンドウで位置情報を許可し、Chrome 開発者ツールの Sensors で下表の座標を設定します。二人でチェックインとチェックアウトを行い、[MVP の受け入れ条件](./docs/MVP.md#受け入れ条件)に沿って候補の表示からトークまで確認します。[Chrome の位置情報シミュレーション](https://developer.chrome.com/docs/devtools/sensors/)

| 松ヶ崎キャンパスのスポット | 緯度 | 経度 | 判定半径 |
| --- | ---: | ---: | ---: |
| 附属図書館 | 35.050063 | 135.783589 | 20 m |
| 大学会館 食堂 | 35.050210 | 135.780590 | 20 m |
| 西門 | 35.049670 | 135.779930 | 20 m |

チェックイン範囲は中心から20 m以内です。座標は現地確認用の初期値です。調整時は `enishi_places` の ID を維持します。[大学公式キャンパスマップ](https://www.kit.ac.jp/uni_index/campus-map/)

ログインすると、チェックイン画面の「スポットを追加」から新しい場所を登録できます。名前と地図上の位置を指定し、チェックインの判定半径を確認して保存します。別の端末では地点一覧を更新すると、新しい場所を選んでチェックインできます。

## 周辺のお店・施設からチェックインする

自分のAPIを使う場合は `.env.local` に次を設定し、APIとExpoを再起動します。キーはサーバー側だけで使い、Gitや端末のバンドルには含めません。

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:4000
GEOAPIFY_API_KEY=発行したGeoapifyのAPIキー
```

[Geoapify管理画面](https://myprojects.geoapify.com/)でキーを発行できます。大会共有APIを使う場合は、そのAPIのサーバーにも新しいコードとキー設定が必要です。端末をつなぐ場合の `npm run phone` はlocalhostをPCのLANアドレスへ置き換えます。

地図の初期表示では登録地点の周辺1 kmを検索します。「現在地の周辺」は位置情報を許可して周辺施設を探します。地図を動かして「この周辺を検索」を押すこともできます。施設ピンを選ぶとサーバーが名前・座標を確認して地点を登録し、その地点の20 m以内でチェックインできます。同じ施設は利用者が違っても同じ地点IDになります。施設情報はGeoapify／OpenStreetMapの提供です。

キー未設定・取得失敗・施設が見つからない場合も「スポットを追加」から地図上の位置と名前を登録できます。検索結果は最大40件で、地域によって掲載状況が異なります。端末の現在地は検索と判定のために送信し、利用者の位置履歴として保存しません。

## Android テスト版を使う

大会では上の **Android APK** を使います。以下は USB で自分の API をテストする場合の手順です。

[USB テスト版のダウンロード](https://github.com/tent-hackathon/ENISHI/releases/tag/v0.1.0-mvp) から **ENISHI-android-test.apk** を取得し、クローンしたプロジェクトの `artifacts/` に保存します。対応 ABI は arm64-v8a と x86_64 です。

1. PC で `npm run api` を起動します。
2. Android 端末の USB デバッグを有効にし、PC と USB で接続して端末に表示される接続許可を承認します。
3. Android SDK Platform-Tools が使えるターミナルで、プロジェクトのルートから次を実行します。

```sh
adb devices
adb reverse tcp:4000 tcp:4000
adb install -r artifacts/ENISHI-android-test.apk
```

端末で **ENISHI** を開き、テスト用アカウントを登録します。この APK はテスト署名で、USB 経由で PC の API に接続するため、使用中は接続を維持します。チームの HTTPS API に接続する場合は、接続先を変更してビルドします。

### Expo で端末を接続する場合

iPhone・Android の Expo Go から開く場合は、PC と端末を同じ Wi-Fi に接続し、次の一つのコマンドで起動します。

```sh
npm run phone
```

このコマンドは PC の LAN アドレスを選び、`localhost` の API 接続先を実機から届くアドレスに置き換え、API と `expo start --go --lan` を起動します。環境ファイルは変更しません。開発ビルド用の QR と取り違えないよう、通常の `npm start` も Expo Go を明示します。開発ビルドを使う場合は `npm run start:dev` です。

1. iPhone は Expo Go と PC の Expo CLI で同じ Expo アカウントにログインします。PC 側の確認は `npx expo whoami`、ログインは `npx expo login`。読み込んだ後も PC の起動コマンドを終了しないでください。[Expo Go のログイン要件](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)
2. [Expo 公式配布ページ](https://expo.dev/go)で SDK 58 に対応する Expo Go を使用します。バージョンのエラーがある場合は [互換性の確認](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)を参照します。
3. iPhone のカメラで新しく表示された QR を読み取ります。接続先は `exp://<PCのLANアドレス>:8081` です。`enishi://` の開発ビルド用リンクや、以前の QR を使い回しません。iOS のローカルネットワーク利用が求められた場合は Expo Go に許可します。

キャッシュを作り直す場合は `npm run phone -- --clear`。VPN や複数のアダプターがある場合は `ENISHI_DEV_HOST` に PC の LAN IPv4 アドレスを指定できます。API ポートは `PORT`、Metro ポートは `ENISHI_METRO_PORT` で変更できます。

スマホの Safari で `http://<PCのLANアドレス>:8081/status` が開き、`packager-status:running` と表示されるか確認すると、端末から PC への接続を切り分けられます。API の確認先は `http://<PCのLANアドレス>:4000/health` です。学内・ゲスト Wi-Fi の端末間通信制限がある場合は、端末間通信のできる同じネットワークで試してください。iOS 実機での最終確認は端末側で行います。

USB 用 Android ビルドを作り直す際は `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000` を指定し、Android プロジェクトの生成時に `ENISHI_ALLOW_LOCAL_HTTP=1` を設定します。

Expo Go の地図表示には独自キーの設定は不要です。独自のアプリと Web のキー設定は次の手順を使います。[公式の地図設定](https://docs.expo.dev/versions/latest/sdk/map-view/)

### Google Maps を iOS・Android・Web に設定する

スマホは `react-native-maps` の Google プロバイダー、Web は Google Maps JavaScript API を使います。地点ピン、20 m の円、一覧の選択、スポット追加は共通です。Web は Google 公式ローダーと Advanced Marker を使い、Leaflet は使いません。

ビルド・配信を担当する PC のプロジェクトルートで `.env.local` に次を設定します。値は Git に含めません。

```dotenv
ENISHI_ANDROID_GOOGLE_MAPS_API_KEY=Android用キー
ENISHI_IOS_GOOGLE_MAPS_API_KEY=iOS用キー
EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=Web用キー
```

| 対象 | 有効にする API とキーの制限 | 反映するタイミング |
| --- | --- | --- |
| Android | Maps SDK for Android。Android アプリ制限に `jp.enishi.app` と実際の APK の署名証明書 SHA-1 を登録 | ネイティブプロジェクトの生成・更新と APK/AAB の再ビルド・再インストール |
| iOS | Maps SDK for iOS。iOS アプリ制限に Bundle ID `jp.enishi.app` を登録 | ネイティブプロジェクトの生成・更新と iOS アプリの再ビルド・再インストール |
| Web | Maps JavaScript API。ウェブサイト制限に実際の HTTPS 配信元（例：`https://your-host.example/*`）と、使用する開発 URL を登録 | `npm run web` の起動／再読み込み、または `npm run build:web` 後の `dist/` 再配信 |

各キーの API 制限も対応する SDK/API に限定します。Web のキーはブラウザーに配信されるため、サイト制限を設定します。LAN で開く場合は、その URL も許可します。

地図は各端末・ブラウザーから Google に直接アクセスします。チェックインなどのデータは従来どおり `EXPO_PUBLIC_API_URL` の共有 API に送ります。**API サーバーの環境変数だけを変更しても地図には反映されません。** Web を export するプロセスと、iOS・Android をビルドするプロセスへ上の変数を渡してください。EAS Build を使う場合は、対応するビルド環境にも設定します。既存の `android/`・`ios/` を使うビルドでは、Expo config plugin の変更をネイティブプロジェクトに反映してからビルドします。JS の export や OTA 更新だけではネイティブのキーは変わりません。

Web の Advanced Marker は、大会デモでは未設定時に Google の `DEMO_MAP_ID` を使用します。本番配信では自身の JavaScript マップ ID を作成し、`EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID` に設定して export します。マップ ID は API キーとは別です。[Advanced Marker の設定](https://developers.google.com/maps/documentation/javascript/advanced-markers/start)

Web ではキー未設定・読み込み失敗・認証失敗を地図内に表示します。地図が使えない場合も、地点一覧からの選択と、スポット追加時の座標入力は利用できます。Google Maps の導入だけで周辺施設検索の API が追加されることはありません。

## チームの Supabase に接続する

半径20 mへの更新には[追加SQL](./supabase/migrations/20261128000000_checkin_radius.sql)を適用します。ローカルDBはAPIの次回起動時に自動更新します。

1. チームの Supabase プロジェクトに[初期スキーマ](./supabase/migrations/20261122000000_enishi_mvp.sql)、[滞在と地点の更新](./supabase/migrations/20261124000000_visit_review.sql)、[置き手紙](./supabase/migrations/20261127000000_letters.sql)の順で未適用の SQL を実行します。メールとパスワードによるログインを有効にします。メール確認を有効にした場合は、登録後に確認リンクを開きます。
2. [.env.example](./.env.example) を `.env.local` にコピーし、`ENISHI_MODE` と `EXPO_PUBLIC_ENISHI_MODE` をどちらも `supabase` にします。`EXPO_PUBLIC_SUPABASE_URL` と `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` を設定し、サーバーだけに `DATABASE_URL` を設定します。Session pooler を使う場合は、マイグレーションで作成したテーブルにアクセスできるロールで接続します。
3. 端末から届く Express のアドレスを `EXPO_PUBLIC_API_URL` に設定します。Web の配信元を変更した場合は、サーバーの `WEB_ORIGINS` にそのオリジンを追加します。API と Expo を再起動すると、認証は Supabase Auth に、トークの新着通知は Supabase Realtime に切り替わります。

## 動作確認

置き手紙の導入、API・DB権限、二人での操作確認は [置き手紙の確認手順](./docs/LETTERS.md) を参照してください。

| コマンド | 確認できること |
| --- | --- |
| `npm run typecheck` | アプリ、Web、API と共有型の整合性 |
| `npm run geb:check` | 地図の相互リンク、ローカル参照、登録したソースの L3 |
| `npm test` | 位置・時間の境界、重複と同時処理、双方同意、参加者の権限、トーク履歴、ローカル再起動後の保存 |
| `npm run build:web` | Web 版を `dist/` に出力 |
| `npm run build:native` | Android・iOS の JavaScript とアセットを `dist-native/` に出力 |

通常のテストはローカルで完結します。PostgreSQL で API テストを再実行する場合は、テストがロールやテーブルを作成するため、`ENISHI_TEST_DATABASE_URL` に専用の一時データベースを指定します。

### 検証記録

| 環境 | MVP 初期版で確認したこと |
| --- | --- |
| Android 9 仮想端末 | APK のインストール、初回の位置情報許可、範囲内外でのチェックイン判定、チェックアウト、双方同意、送受信と再起動後の履歴。[トーク画面の記録](./artifacts/Android-聊天验收.png) |
| Chromium | 二つのアカウントで、テスト座標での範囲内外の判定、すれ違いの集計から双方同意、送受信と再読み込み後の履歴まで確認。時刻は専用のテストサービスで制御。 |
| PGlite と PostgreSQL 16 | 時間の境界、日付をまたぐ滞在、重複と同時処理、候補の合算、第三者からのアクセス制限。独立した PostgreSQL でマイグレーション、メッセージの公開設定、行レベルのアクセス制御も確認。 |
| ビルド | TypeScript の型チェック、Web ビルド、Android・iOS 向けのコードとアセットの出力。Android APK の署名、ZIP の整合性、ネイティブライブラリの 16 KB アラインメントを確認。 |

現行版で残っている確認項目は [開発引き継ぎ](./docs/HANDOFF.md#次に確認すること) にまとめています。

## 開発資料

| 知りたいこと | 参照先 |
| --- | --- |
| 現在の進捗と、次に確認すること | [開発引き継ぎ](./docs/HANDOFF.md) |
| MVP の仕様、受け入れ条件、当日のデモ | [MVP ガイド](./docs/MVP.md) |
| チームの分担、AI への依頼、レビューと引き継ぎ | [AGENTS.md](./AGENTS.md) |
| 機能の入口、モジュールの責務と依存関係 | [L1 プロジェクト地図](./L1.md) |
| GEB の記載形式、更新方法、検査対象 | [GEB の保守手順](./docs/ENISHI-GEB.md) |
| 技術の役割と選定理由 | [技術スタック](./docs/TECH_STACK.md) |
| HTTP の操作と共有型 | [HTTP 操作一覧](./docs/MODULES.md) |

## Windows から Android に接続する

`ipconfig` で Wi-Fi の IPv4 を確認し（例: `192.168.1.20`）、`.env.local` に設定します。既存ファイルがある場合は該当行だけ変更してください。

```dotenv
ENISHI_MODE=local
EXPO_PUBLIC_ENISHI_MODE=local
HOST=0.0.0.0
PORT=4000
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000
```

API 用 PowerShell:

```powershell
cd C:\ito\ENISHI
npm.cmd run api
```

スマホのブラウザーで `http://192.168.1.20:4000/health` を開きます。開かなければ同じ Wi-Fi、API の待受表示、Windows Firewall のプライベートネットワークでの TCP 4000 の許可、Wi-Fi の端末間通信制限を確認します。

別の PowerShell:

```powershell
cd C:\ito\ENISHI
npm.cmd start -- --go --lan
```

対応する Expo Go で QR を開きます。Metro のポート（通常8081）も到達可能にしてください。起動ログの `[ENISHI API]` で接続先を確認し、登録 → ログイン → プロフィール保存・取得 → 場所一覧を試します。

| 接続方法 | EXPO_PUBLIC_API_URL | API の HOST | 補足 |
| --- | --- | --- | --- |
| Expo Go / LAN 実機 | `http://PCのLANアドレス:4000` | `0.0.0.0` | Metro と API の両方へ到達が必要 |
| APK / USB | `http://127.0.0.1:4000` | `127.0.0.1` | `adb reverse tcp:4000 tcp:4000` を実行 |
| APK / LAN | `http://PCのLANアドレス:4000` | `0.0.0.0` | ビルド時にURLを埋め込む |
| Android Studio 標準エミュレーター | `http://10.0.2.2:4000` | `127.0.0.1` | または adb reverse と `127.0.0.1` |

大会期間外のネイティブ版は未設定を、すべてのネイティブ版は明示した `localhost` を起動時の設定エラーとして表示します。明示した `127.0.0.1` はUSB用として許可しますが、adb reverse がなければ端末自身への接続になります。待受用の `0.0.0.0` は接続先には使えません。

### 設定の反映と HTTP の許可

API はプロセスの環境変数を優先し、`.env.local` → `.env` の順で補います。Expo CLI は標準の `.env` ファイル群を読み、`process.env.EXPO_PUBLIC_API_URL` の直接参照をバンドル時に置換します。PowerShell に残った `$env:EXPO_PUBLIC_API_URL` や `$env:HOST` がファイル設定を上書きしていないか確認してください。Expo Go は変更後に完全な Reload、API は再起動が必要です。APK はPCの `.env.local` を起動時に読みません。URL変更には再ビルド・再インストールが必要です。[Expo の環境変数](https://docs.expo.dev/guides/environment-variables/)

HTTP 接続する Android APK は、ネイティブプロジェクト生成・ビルド時に次を設定します。既存の `app.config.js` のプラグインが `usesCleartextTraffic: true` を反映します。

```powershell
$env:ENISHI_ALLOW_LOCAL_HTTP = '1'
# USB 用。LAN 用ではPCのIPv4に置き換える。
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:4000'
npx.cmd expo prebuild --platform android
npx.cmd expo run:android --variant release
adb reverse tcp:4000 tcp:4000
```

Android SDK / JDK が必要です。既存の `android` ディレクトリがある場合も設定を再反映してからビルドします。アンインストールやデータ消去をせず、同じ署名のAPKで更新してください。Expo Go 自体の設定はこのフラグでは変更されません。Supabase / 本番の HTTPS 接続ではHTTP許可は不要です。

画面が開かず終了する場合は `adb logcat -d` の `FATAL EXCEPTION`、`ReactNativeJS`、`CLEARTEXT` を確認します。通信失敗時には接続先と `/health` の確認方法を画面に表示し、15秒で接続をタイムアウトします。古いURLがログに出る場合はビルドに埋め込まれた設定を確認してください。`build:web` / `build:native` はAPKを生成しません。
