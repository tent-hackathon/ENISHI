# ENISHI（縁）

ENISHI は、松ヶ崎キャンパスで何度も同じ場所に居合わせた人が、互いに「話してみたい」と思ったときに会話を始められるアプリです。スマートフォンが主な利用端末で、PC のブラウザーでも同じ画面を操作できます。

## すれ違いからトークまで

1. メールアドレスとパスワードで登録し、ニックネームと短い自己紹介を入力します。
2. 附属図書館・大学会館 食堂・西門から場所を選んでチェックインし、退出時にチェックアウトします。チェックイン時に現在地を確認します。
3. 同じ場所で二人の滞在が **5 分以上**重なると、すれ違いが 1 回記録されます。同じ相手・同じ場所では日本時間の 1 日につき 1 回まで。場所や日をまたいで合計 **3 回**になると、相手のプロフィールが候補に表示されます。
4. 一人が「縁を結ぶ」を押すと返事を待つ状態になり、もう一人も同意すると、二人だけのトークが開きます。アプリを開き直しても履歴を読めます。

## PC で動かす

Node.js 22.13 以上を用意し、リポジトリをクローンします。

```sh
git clone https://github.com/tent-hackathon/ENISHI.git
cd ENISHI
npm ci
npm run api
```

もう一つのターミナルで同じディレクトリを開き、`npm run web` を実行します。画面は [localhost:8081](http://localhost:8081)、API の起動確認は [localhost:4000/health](http://localhost:4000/health) です。初期設定では Supabase のアカウントは不要です。ローカルの認証を使い、データは PGlite で `.data/postgres` に保存します。

**二人で試すには**、通常ウィンドウとシークレットウィンドウで別々のアカウントを登録します。各ウィンドウで位置情報を許可し、Chrome 開発者ツールの Sensors で下表の座標を設定します。二人ともチェックインし、5 分以上経ってからそれぞれチェックアウトします。同日に三つの場所で 1 回ずつ試せば、第 3 回の後に候補の表示からトークまで確認できます。[Chrome の位置情報シミュレーション](https://developer.chrome.com/docs/devtools/sensors/)

| 松ヶ崎キャンパスのスポット | 緯度 | 経度 | 仮の判定半径 |
| --- | ---: | ---: | ---: |
| 附属図書館 | 35.050063 | 135.783589 | 100 m |
| 大学会館 食堂 | 35.050210 | 135.780590 | 100 m |
| 西門 | 35.049670 | 135.779930 | 80 m |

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

1. チームの Supabase プロジェクトに[マイグレーション](./supabase/migrations/20261122000000_enishi_mvp.sql)を適用し、メールとパスワードによるログインを有効にします。メール確認を有効にした場合は、登録後に確認リンクを開きます。
2. [.env.example](./.env.example) を `.env.local` にコピーし、`ENISHI_MODE` と `EXPO_PUBLIC_ENISHI_MODE` をどちらも `supabase` にします。`EXPO_PUBLIC_SUPABASE_URL` と `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` を設定し、サーバーだけに `DATABASE_URL` を設定します。Session pooler を使う場合は、マイグレーションで作成したテーブルにアクセスできるロールで接続します。
3. 端末から届く Express のアドレスを `EXPO_PUBLIC_API_URL` に設定します。Web の配信元を変更した場合は、サーバーの `WEB_ORIGINS` にそのオリジンを追加します。API と Expo を再起動すると、認証は Supabase Auth に、トークの新着通知は Supabase Realtime に切り替わります。

## 動作確認

| コマンド | 確認できること |
| --- | --- |
| `npm run typecheck` | アプリ、Web、API と共有型の整合性 |
| `npm test` | 位置・時間の境界、重複と同時処理、双方同意、参加者の権限、トーク履歴、ローカル再起動後の保存 |
| `npm run build:web` | Web 版を `dist/` に出力 |
| `npm run build:native` | Android・iOS の JavaScript とアセットを `dist-native/` に出力 |

通常のテストはローカルで完結します。PostgreSQL で API テストを再実行する場合は、テストがロールやテーブルを作成するため、`ENISHI_TEST_DATABASE_URL` に専用の一時データベースを指定します。

Android 9 の仮想端末で APK のインストール、初回の位置情報許可、範囲内外の判定、双方同意、メッセージの送受信、再起動後の履歴を確認しました。Chromium では 2 アカウントで 3 回のすれ違いからトークまで操作し、PGlite と PostgreSQL 16 では 4 分 59 秒と 5 分の境界、日付をまたぐ滞在、重複防止、第三者からのアクセス制限を確認しました。[Android のトーク画面](./artifacts/Android-聊天验收.png)

キャンパスでの位置精度、iPhone 実機、チームの Supabase 環境でのログインとリアルタイム通知は今後の確認項目です。

## コードマップ

| 機能 | クライアント | サーバー |
| --- | --- | --- |
| ログイン・プロフィール | [アカウント画面](./client/Account.tsx)・[セッション](./client/auth.ts) | [認証](./server/auth.ts)・[API](./server/app.ts) |
| チェックイン・チェックアウト・すれ違い | [スポット画面](./client/Places.tsx) | [滞在と重複判定](./server/visits.ts) |
| 候補・双方同意 | [すれ違い画面](./client/Connections.tsx) | [候補と会話](./server/connections.ts) |
| トーク | [トーク画面](./client/Chat.tsx) | [メッセージと履歴](./server/connections.ts) |
| API の型とテスト | [API クライアント](./client/api.ts)・[共有型](./shared/contracts.ts) | [API テスト](./server/enishi.test.ts)・[マイグレーション](./supabase/migrations/20261122000000_enishi_mvp.sql) |

技術を選んだ理由は[技術スタック](./docs/TECH_STACK.md)、機能ごとの合格条件は[MVP 開発・検証ガイド](./docs/MVP.md)にまとめています。開発に参加する場合は[チーム開発ガイド](./AGENTS.md)と[モジュールの責務](./docs/MODULES.md)を参照してください。[中文 README](./README.zh-CN.md)
