# ENISHI（縁）

ENISHI は、運営が用意したスポットで何度も居合わせた人が、互いに「話してみたい」と思ったときに会話を始められるアプリです。スマートフォンが主な利用端末で、PC のブラウザーでも同じ画面を操作できます。

[PC で試す](#pc-で動かす) · [Android テスト版を使う](#android-テスト版を使う) · [開発資料](#開発資料) · [中文快速开始](./README.zh-CN.md)

## PC で動かす

Node.js 22.13 以上を用意し、リポジトリをクローンします。

```sh
git clone https://github.com/tent-hackathon/ENISHI.git
cd ENISHI
npm ci
npm run api
```

もう一つのターミナルで同じディレクトリを開き、`npm run web` を実行します。画面は [localhost:8081](http://localhost:8081)、API の起動確認は [localhost:4000/health](http://localhost:4000/health) です。初期設定では Supabase のアカウントは不要です。ローカルの認証を使い、データは PGlite で `.data/postgres` に保存します。

**二人で試すには**、通常ウィンドウとシークレットウィンドウで別々のアカウントを登録します。各ウィンドウで位置情報を許可し、Chrome 開発者ツールの Sensors で下表の座標を設定します。二人でチェックインとチェックアウトを行い、[MVP の受け入れ条件](./docs/MVP.md#受け入れ条件)に沿って候補の表示からトークまで確認します。[Chrome の位置情報シミュレーション](https://developer.chrome.com/docs/devtools/sensors/)

| 松ヶ崎キャンパスのスポット | 緯度 | 経度 | 仮の判定半径 |
| --- | ---: | ---: | ---: |
| 附属図書館 | 35.050063 | 135.783589 | 100 m |
| 大学会館 食堂 | 35.050210 | 135.780590 | 40 m |
| 西門 | 35.049670 | 135.779930 | 30 m |

座標と半径は現地で調整するための初期値です。調整時は `enishi_places` の ID を維持します。[大学公式キャンパスマップ](https://www.kit.ac.jp/uni_index/campus-map/)

## Android テスト版を使う

[Android テスト版のダウンロード](https://github.com/tent-hackathon/ENISHI/releases/tag/v0.1.0-mvp) から **ENISHI-android-test.apk** を取得し、クローンしたプロジェクトの `artifacts/` に保存します。対応 ABI は arm64-v8a と x86_64 です。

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

端末と PC を同じネットワークに接続します。API 側は `HOST=0.0.0.0`、クライアント側は `EXPO_PUBLIC_API_URL=http://<PCのLANアドレス>:4000` に設定し、API と `npm start -- --go --lan` を起動します。Expo Go は SDK 58 に対応するビルドを使います。iOS は対応する Expo Go または署名済みの開発ビルドを使い、位置情報とローカルネットワークへのアクセスを許可します。[Expo Go の互換性](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/) · [iOS 実機でのセットアップ](https://docs.expo.dev/get-started/set-up-your-environment/?platform=ios&device=physical&mode=expo-go)

USB 用 Android ビルドを作り直す際は `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000` を指定し、Android プロジェクトの生成時に `ENISHI_ALLOW_LOCAL_HTTP=1` を設定します。

## チームの Supabase に接続する

1. チームの Supabase プロジェクトに[初期スキーマ](./supabase/migrations/20261122000000_enishi_mvp.sql)、[滞在と地点の更新](./supabase/migrations/20261124000000_visit_review.sql)の順で未適用の SQL を実行します。メールとパスワードによるログインを有効にします。メール確認を有効にした場合は、登録後に確認リンクを開きます。
2. [.env.example](./.env.example) を `.env.local` にコピーし、`ENISHI_MODE` と `EXPO_PUBLIC_ENISHI_MODE` をどちらも `supabase` にします。`EXPO_PUBLIC_SUPABASE_URL` と `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` を設定し、サーバーだけに `DATABASE_URL` を設定します。Session pooler を使う場合は、マイグレーションで作成したテーブルにアクセスできるロールで接続します。
3. 端末から届く Express のアドレスを `EXPO_PUBLIC_API_URL` に設定します。Web の配信元を変更した場合は、サーバーの `WEB_ORIGINS` にそのオリジンを追加します。API と Expo を再起動すると、認証は Supabase Auth に、トークの新着通知は Supabase Realtime に切り替わります。

## 動作確認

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
