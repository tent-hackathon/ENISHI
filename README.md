# ENISHI（縁）

ENISHI は、運営が用意したスポットで何度も居合わせた人が、互いに「話してみたい」と思ったときに会話を始められるアプリです。スマートフォンが主な利用端末で、PC のブラウザーでも同じ画面を操作できます。

[PC で試す](#pc-で動かす) · [Android テスト版を使う](#android-テスト版を使う) · [コーディングエージェントと開発する](#コーディングエージェントと開発する)

## すれ違いからトークまで

1. メールアドレスとパスワードで登録し、ニックネームと短い自己紹介を入力します。
2. スポットを選んでチェックインし、退出時にチェックアウトします。チェックイン時に現在地を確認します。今回のデモには、松ヶ崎キャンパスの附属図書館・大学会館 食堂・西門を設定しています。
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

## コーディングエージェントと開発する

エージェントに作業を頼むときは、最初にリポジトリ直下の `AGENTS.md` を読んでもらい、担当する機能と「何ができれば完了か」を伝えてください。チームで使う資料は次の場所にあります。

| 資料 | どんなときに使うか |
| --- | --- |
| [AGENTS.md](./AGENTS.md) | 着手前に、既存の差分の扱い、API を変えるときの相談先、検証と引き継ぎの約束を確認する。 |
| [GEB 開発ガイド](./docs/ENISHI-GEB.md) | GEB は、機能から実装までをたどるための案内。まず L1 の[コードマップ](#コードマップ)で入口を探し、L2 の[モジュール説明](./docs/MODULES.md)で責務と依存先をつかむ。L3 は重要なファイル冒頭のコメントで、入力・出力・役割（Input / Output / Pos）を確認できる。[チェックイン処理の例](./server/visits.ts) |
| [MVP 開発・検証ガイド](./docs/MVP.md) | 担当機能の合格条件を決める。たとえば、同じ場所で滞在が 4 分 59 秒重なった場合と、ちょうど 5 分重なった場合を別々に試す。 |
| [共有型](./shared/contracts.ts)・[API テスト](./server/enishi.test.ts) | 画面と API が受け渡す値を確かめ、変更後も両者が同じ仕様で動くかを検証する。使えるコマンドは[動作確認](#動作確認)を参照。 |

### 複数人・複数エージェントで作業するときの約束

1. **着手前に担当を共有する。** Issue・PR・Discord の該当スレッドに、担当者、変更する範囲、完了条件を短く書きます。並行作業はタスクごとにブランチを分けるとレビューしやすくなります。同じファイルに触れる場合は、誰がどこを編集し、どちらを先に取り込むかを決めます。
2. **共有部分の変更は利用側と合わせる。** たとえばチェックイン API に新しいエラーを加えるなら、API 担当が応答例を示し、画面担当と表示方法を決めます。共有型を更新し、PR を分ける場合は相互にリンクします。エージェントが提案した仕様変更は、担当者がチームに確認してから実装します。
3. **完了を確認するのは担当者。** 差分を読み、変更に応じて型チェック、API テスト、該当画面の操作を確認します。コードの入口・責務・入出力が変わったら、説明が古くなった GEB の層も同じ PR で更新します。
4. **次の人が再開できる形で渡す。** PR や引き継ぎには「何を変えたか」「どう確認し、どんな結果だったか」「次の人に何を確認してほしいか」を残します。作業途中なら、ブランチ名、未確認の点、再開箇所も添えてください。

**エージェントへの依頼例**

> AGENTS.md を読み、チェックイン時に位置情報が許可されなかった場合の画面表示を担当してください。対象は client/Places.tsx です。完了条件は、利用者が次に何をすればよいか画面で分かることです。API 側にも変更が必要なら、先に該当箇所を共有してください。最後に差分と、実際に試した操作・結果をまとめてください。

## コードマップ

| 機能 | クライアント | サーバー |
| --- | --- | --- |
| ログイン・プロフィール | [アカウント画面](./client/Account.tsx)・[セッション](./client/auth.ts) | [認証](./server/auth.ts)・[API](./server/app.ts) |
| チェックイン・チェックアウト・すれ違い | [スポット画面](./client/Places.tsx) | [滞在と重複判定](./server/visits.ts) |
| 候補・双方同意 | [すれ違い画面](./client/Connections.tsx) | [候補と会話](./server/connections.ts) |
| トーク | [トーク画面](./client/Chat.tsx) | [メッセージと履歴](./server/connections.ts) |
| API の型とテスト | [API クライアント](./client/api.ts)・[共有型](./shared/contracts.ts) | [API テスト](./server/enishi.test.ts)・[マイグレーション](./supabase/migrations/20261122000000_enishi_mvp.sql) |

各技術の役割と選定理由は[技術スタック](./docs/TECH_STACK.md)にまとめています。[中文 README](./README.zh-CN.md)
