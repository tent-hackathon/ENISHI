# ENISHI（縁）

> 窓の外のイチョウ、あおいさんも見ていたんですね。

これは、デモではるがあおいに送った最初のメッセージです。二人は知り合う前、同じ図書館で同じ木のことを「置き手紙」に書いていました。ENISHI は、キャンパスで何度か居合わせた相手と、お互いが「話してみたい」と思ったときにトークを始められるアプリです。

**58 Tent（テント）** ｜ 58ハッカソン2026 feat.関西学生エンジニア in 京都工芸繊維大学

[大会作品ページ（Topa’z）](https://topaz.dev/projects/76a8a5wh11s6ihc9) · [会場 Web 版（11 月 29 日まで）](https://desktop-63kmdde.tailfe88c7.ts.net/) · [約1分の体験デモ](https://desktop-63kmdde.tailfe88c7.ts.net/demo/) · [画面で見る](#二人が話し始めるまで) · [チーム入口](#チーム入口) · [简体中文](./README.zh-CN.md)

![図書館、学食、並木道で二人の日常が重なる様子を描いたコンセプトイラスト](./docs/images/judges/campus.jpg)

<!-- 表紙イラスト制作記録（ImageGen）
横長のパノラマ挿絵、約3:1。京都の大学に通う学生二人が、図書館、学食、並木道で何度か居合わせる。一枚の上質な日本の書籍用の版画として、同じ二人の学生とキャンパスの三つの場面を左から右へゆるやかにつなぐ。ひとすじの細い臙脂色の糸が場面を結ぶ。温かい生成り色の紙、深いボルドーとセージグリーンの限定色、繊細な木版の線。文字・ロゴ・端末画面は入れない。
-->

大会テーマの「ito」から、私たちが考えたのは人と人を結ぶ「糸」でした。図書館でよく顔を合わせても、話しかける用事は案外ありません。そこで、まず何度か居合わせたことが分かり、そのあとで話すかどうかを一人ずつ選べるようにしました。

## 二人が話し始めるまで

金曜の朝は附属図書館、昼は大学会館の食堂、土曜の朝はまた図書館。あおいとはるは、それぞれの場所にチェックインし、毎回 **5 分以上** 同じ場所で過ごしました。土曜の朝、二人がチェックアウトすると、あおいの「すれ違い」に初めてはるのプロフィールが出てきます。

<p>
  <a href="./docs/images/judges/check-in.png"><img src="./docs/images/judges/check-in.png" alt="あおいが附属図書館にチェックインしている地図" width="255" align="top"></a>
  <a href="./docs/images/judges/candidate.png"><img src="./docs/images/judges/candidate.png" alt="3 回すれ違ったはるのプロフィールと「縁を結ぶ」ボタン" width="255" align="top"></a>
  <a href="./docs/images/judges/chat.png"><img src="./docs/images/judges/chat.png" alt="あおいとはるが図書館のイチョウについて話すトーク画面" width="255" align="top"></a>
</p>

プロフィールが出るのは **3 回目** のすれ違いからです。チェックインできる範囲はスポットの中心から **75 m 以内**。二人がチェックアウトした後で滞在の重なりを数えます。同じ日に同じ場所を何度出入りしても 1 回です（日付は日本時間）。

あおいが「縁を結ぶ」を押すと、画面には「相手の同意を待っています」と出ます。はるも押すと、初めて二人だけのトークが開きます。やり取りしたメッセージはあとから読み返せます。[すれ違いの判定例と受け入れ条件](./docs/MVP.md)

### 図書館の窓から見えた景色を、赤い糸に結ぶ

金曜の朝、図書館にチェックインしたあおいは、Web 版の「置き手紙」から「AR で置き手紙を開く」を選びます。「はじめる」を押してスマホを少し上に向けると、カメラに映る図書館に紅葉が舞い、頭上には赤い糸が渡っています。あおいは窓の外のイチョウを見て、「書いて結ぶ」で次に来る人へ一言。「結ぶ」を押すと、手元の和紙が細く折りたたまれ、見上げた先の糸におみくじのように結ばれます。

同じ図書館にチェックインした人が結び目をタップすると、紙がほどけて手元に開きます。「手紙と返信を読む」から返事を書き、読み終えたら「結びなおす」で糸に戻せます。画面の左右には、そちらを向くとあと何通あるかが出ます。「まとめて読む」なら一覧から選べます。自分の手紙は確認して削除でき、その手紙についた返信も一緒に消えます。

風景の色は、紅葉が舞う「紅葉」、墨絵のような「墨」、藍色に灯りが浮かぶ「宵」から選べます。糸に並ぶのは最大 60 通で、手紙には古い順に番号がつきます。方位を取得できる端末では、次に訪れた人も同じ方角の糸にその手紙を見つけられます。記録するのは糸の上の結び位置です。書いた人が図書館のどこに立っていたかは記録せず、カメラ映像も端末の外に送ったり保存したりしません。

**Web 版 AR（試作）** は端末に合わせて表示を変えます。対応する Android の Chrome では、床に現れた輪をタップして頭上に糸を張ります。iPhone の Safari では端末の向きで見回し、カメラのない PC では仮の風景をドラッグします。Android アプリには Web 版の案内が表示されます。[AR の仕組みと端末別の検証状況](./docs/AR-LETTERS.md)

### 「あの日、同じイチョウを見てたんだ」

金曜の朝、はるは「本を返しに来たら、窓の外のイチョウが見ごろでした。」と書きました。あおいの手紙にも「図書館の窓から見えるイチョウ、今日は一段と黄色い。」とあります。縁を結んだあと、トーク右上の「足跡」からその日の図書館を開くと、この二通を一緒に読めます。

<p>
  <a href="./docs/images/judges/letters.png"><img src="./docs/images/judges/letters.png" alt="二人が図書館の窓から見たイチョウについて別々に書いた置き手紙" width="300" align="top"></a>
  <a href="./docs/images/judges/footprints.png"><img src="./docs/images/judges/footprints.png" alt="図書館で二度、食堂で一度すれ違った略図と、金曜の朝に書いた二人の原文" width="300" align="top"></a>
</p>

**置き手紙**は、その場所に来た人に宛てて書きます。チェックイン中は 200 字までの手紙を残せます。公開期間は投稿から 7 日間で、そのスポットにチェックイン中の人が読んだり返信したりできます。

**足跡**には、二人が居合わせた日と場所がカードで並びます。二人が縁を結ぶと、赤い糸の結び目が一つずつほどけてカードになり、重なっていきます。「スキップ」ですぐに足跡を見ることもできます。開くと、その回にそれぞれが書いた手紙を読み返せます。AI を有効にしている場合は、公開中の二人の原文に共通点があるときだけ、カードに一言添えます。

書いた人が手紙を削除したり、7 日間の公開期間が終わったりすると、その原文と、それをもとにした AI の一言は足跡から消えます。居合わせた日と場所は残ります。端末の現在地はスポットまでの距離の確認などに使い、滞在記録にはスポットと入退場時刻を保存します。[置き手紙と足跡の仕様](./docs/LETTERS.md) · [記録するデータ](./L1.md)

*画像は大会版の Web 画面です。人物・滞在・手紙・トーク・AI の一言にはデモ用データを使っています。各画像を押すと拡大できます。*

## 11 月 28・29 日に会場で使う

[Web 版を開く](https://desktop-63kmdde.tailfe88c7.ts.net/) · [Android APK をダウンロード](https://desktop-63kmdde.tailfe88c7.ts.net/downloads/ENISHI.apk) · [大会終了後・会場外から PC で試す](#pc-で動かす)

**一人で試すなら、置き手紙を書いてみてください。** スマホのブラウザーで Web 版を開き、メールアドレスとパスワードで登録して、ニックネームと自己紹介を保存します。松ヶ崎キャンパスで位置情報を許可し、地図か一覧から今いる場所を選んでチェックインすると、その場所の赤い糸に一通結べます。[AR の置き手紙を画面で見る](#図書館の窓から見えた景色を赤い糸に結ぶ)

**二人で試すなら、それぞれの端末で別のアカウントを使います。** 短いデモでは、過去 2 回分のすれ違いをあらかじめ用意します。3 回目に同じ場所で一通ずつ手紙を書き、滞在が 5 分以上重なってから順にチェックアウトしてください。「縁を結ぶ」は一人ずつ押すと、返事待ちからトークが開くまでの違いが見えます。足跡で相手の手紙を読んだら、その話を一言送ってみてください。[二台でのデモ手順](./docs/MVP.md#当日のデモ)

会場版 Web と APK は同じサーバーを使います。提供期間は **2026 年 11 月 30 日 00:00（日本時間）まで**です。終了後も掲載画像で体験をたどれます。リポジトリのコピーがあれば PC でも再現できます。

## 58 Tent がつくったもの

| チームが取り組んだこと | 実装・検証をたどる |
| --- | --- |
| **地図とチェックイン**　誰かが登録した場所を、ほかの人も Web やスマホの地図から選べるようにしました。周辺施設も検索できます。自動チェックイン・チェックアウトは利用者がオンにしたとき、チェックイン画面を開いている間に動きます。 | [チェックイン画面](./client/Places.tsx) · [施設検索と登録](./server/facilities.ts) |
| **二人だけのトーク**　サーバーで二人の入退場時刻を突き合わせ、同じ日に同じ場所で会った分は一度だけ数えます。誰が「縁を結ぶ」を押したかは一人ずつ記録し、メッセージを読み書きできるのはトークの参加者だけにしました。 | [滞在の集計](./server/visits.ts) · [同意とトーク](./server/connections.ts) · [境界・権限のテスト](./server/enishi.test.ts) |
| **置き手紙と足跡**　まず、場所に手紙を残して返信できるようにしました。次に、二人が縁を結んだとき、その場所で書いた手紙が重なる演出を加えました。トークからも足跡を開けるので、あとで原文を読み返せます。 | [置き手紙の統合 #5](https://github.com/tent-hackathon/ENISHI/pull/5) · [足跡の統合 #11](https://github.com/tent-hackathon/ENISHI/pull/11) |
| **会場での修正**　屋内で Web 版が現在地を取得できず、チェックインに失敗することがありました。位置を取り直す処理とエラー表示を見直し、端末が報告する誤差とスポットまでの距離を別々に判定するようにしました。Android 配布版が開いてすぐ終了する不具合も修正しました。 | [測位の再取得 #16](https://github.com/tent-hackathon/ENISHI/pull/16) · [距離判定 #17](https://github.com/tent-hackathon/ENISHI/pull/17) · [Android 起動 #18](https://github.com/tent-hackathon/ENISHI/pull/18) |

大会版の Web と Android は React Native / Expo で画面を共有し、同じ Express API と PGlite データベースを使っています。片方がスマホで追加したスポットに、もう片方はブラウザーからチェックインできます。周辺施設の検索には Geoapify、手紙の共通点を一言添える機能には任意で DeepSeek を使います。別環境では Supabase Auth・PostgreSQL・Realtime にも切り替えられます。[技術スタック](./docs/TECH_STACK.md) · [大会環境と実機で残る確認](./docs/HANDOFF.md)

## チーム入口

作業を引き継ぐときは、まず **HANDOFF.md** で前の担当者がどこまで試したかを確認します。担当の決め方は **AGENTS.md** に、変更するコードとテストの場所は **GEB** にまとめています。

| 入口 | チームでの使い方 |
| --- | --- |
| [開発引き継ぎ · HANDOFF.md](./docs/HANDOFF.md) | 大会版の接続先、実装・検証したこと、キャンパスや実機で次に確かめることを引き継ぎます。 |
| [共同開発の約束 · AGENTS.md](./AGENTS.md) | Issue・PR で担当範囲と完了条件を合わせ、AI が加えた変更も担当者が差分と動作を確認します。 |
| [GEB の入口 · L1.md](./L1.md) · [GEB の保守手順](./docs/ENISHI-GEB.md) | L1 のプロジェクト地図から、L2 のモジュール地図、L3 のファイル先頭コメントへ進みます。たとえば「5 分」を調べるなら、[共有定数](./shared/contracts.ts)と[判定テスト](./server/enishi.test.ts)までたどれます。地図とコードの参照は `npm run geb:check` で検査します。 |

### 開発資料

[MVP 仕様・デモ](./docs/MVP.md) · [HTTP 操作一覧](./docs/MODULES.md) · [動作確認](#動作確認) · [Android・Expo Go](#android-テスト版を使う) · [チーム用 GitHub Release](https://github.com/tent-hackathon/ENISHI/releases/tag/v1.0.1-hackathon)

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
| 附属図書館 | 35.050063 | 135.783589 | 75 m |
| 大学会館 食堂 | 35.050210 | 135.780590 | 75 m |
| 西門 | 35.049670 | 135.779930 | 75 m |

選んだ地点の中心から 75 m 以内でチェックインできます。Web は誤差 100 m 以内、ネイティブアプリは誤差 40 m 以内の測位結果を使います。座標は現地確認用の初期値です。調整時は `enishi_places` の ID を維持します。[大学公式キャンパスマップ](https://www.kit.ac.jp/uni_index/campus-map/)

ログインすると、チェックイン画面の「スポットを追加」から新しい場所を登録できます。名前と地図上の位置を指定し、チェックインの判定半径を確認して保存します。別の端末では地点一覧を更新すると、新しい場所を選んでチェックインできます。

<details>
<summary>開発・端末設定を開く（周辺施設の API、Android、Expo Go、Supabase）</summary>

開発中の画面を試す場合は、依存関係の導入後に `npm run web`、または対応する Expo Go で `npm start -- --go` の QR を開きます。大会中は API の指定を省略できます。以前の `.env.local` やシェルに `EXPO_PUBLIC_API_URL` を設定している場合は、その値が優先されます。

## 周辺のお店・施設からチェックインする

自分のAPIを使う場合は `.env.local` に次を設定し、APIとExpoを再起動します。キーはサーバー側だけで使い、Gitや端末のバンドルには含めません。

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:4000
GEOAPIFY_API_KEY=発行したGeoapifyのAPIキー
```

[Geoapify管理画面](https://myprojects.geoapify.com/)でキーを発行できます。大会共有APIを使う場合は、そのAPIのサーバーにも新しいコードとキー設定が必要です。端末をつなぐ場合の `npm run phone` はlocalhostをPCのLANアドレスへ置き換えます。

地図の初期表示では登録地点の周辺1 kmを検索します。「現在地の周辺」は位置情報を許可して周辺施設を探します。地図を動かして「この周辺を検索」を押すこともできます。施設ピンを選ぶとサーバーが名前・座標を確認して地点を登録し、その地点の75 m以内でチェックインできます。同じ施設は利用者が違っても同じ地点IDになります。施設情報はGeoapify／OpenStreetMapの提供です。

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

Expo Go の地図表示には追加のキー設定は不要です。独自の Android 開発・配布ビルドでは、Google Cloud で Maps SDK for Android を有効にし、パッケージ名と署名の SHA-1 で制限した API キーを `ENISHI_ANDROID_GOOGLE_MAPS_API_KEY` に設定してから再ビルドします。iOS は標準の Apple Maps を使います。[公式の地図設定](https://docs.expo.dev/versions/latest/sdk/map-view/)

## チームの Supabase に接続する

Supabase は、未適用のマイグレーションを番号順に適用します。[75 m の判定半径](./supabase/migrations/20261129113000_checkin_radius_75.sql)に続いて、[マッチング設定](./supabase/migrations/20261129120000_matching_preferences.sql)、[異性限定設定](./supabase/migrations/20261129120100_opposite_gender.sql)、[アカウント画像用の滞在検索索引](./supabase/migrations/20261129121000_frequent_place_index.sql)の順です。ローカルDBはAPIの次回起動時に自動更新します。

1. チームの Supabase プロジェクトに[初期スキーマ](./supabase/migrations/20261122000000_enishi_mvp.sql)、[滞在と地点の更新](./supabase/migrations/20261124000000_visit_review.sql)、[置き手紙](./supabase/migrations/20261127000000_letters.sql)に続く更新を含め、未適用の SQL を番号順に実行します。メールとパスワードによるログインを有効にします。メール確認を有効にした場合は、登録後に確認リンクを開きます。
2. [.env.example](./.env.example) を `.env.local` にコピーし、`ENISHI_MODE` と `EXPO_PUBLIC_ENISHI_MODE` をどちらも `supabase` にします。`EXPO_PUBLIC_SUPABASE_URL` と `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` を設定し、サーバーだけに `DATABASE_URL` を設定します。Session pooler を使う場合は、マイグレーションで作成したテーブルにアクセスできるロールで接続します。
3. 端末から届く Express のアドレスを `EXPO_PUBLIC_API_URL` に設定します。Web の配信元を変更した場合は、サーバーの `WEB_ORIGINS` にそのオリジンを追加します。API と Expo を再起動すると、認証は Supabase Auth に、トークの新着通知は Supabase Realtime に切り替わります。

</details>

## 動作確認

大会版のコード（`3eec8e2`）でローカルの自動テスト 45 件が通過しました。たとえば、片方が同意した時点のアクセス権、第三者による会話の読み書き、手紙の削除・公開終了後に足跡の原文と AI の一言が消えることを検査しています。[すれ違い・会話のテスト](./server/enishi.test.ts) · [手紙のテスト](./server/letters.test.ts)

<details>
<summary>検証コマンドと環境別の記録を開く</summary>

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

</details>

<details>
<summary>Windows で Android 端末を開発用 API に接続する手順を開く</summary>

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

</details>
