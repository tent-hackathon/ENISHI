# HTTP 操作一覧

モジュールごとの責務と読み順は [L1](../L1.md)、型の変更に伴う確認先は[共有契約の地図](../shared/L2.md)にあります。パスと HTTP ステータスの実装は [Express ルーター](../server/app.ts)、呼び出し元は [API クライアント](../client/api.ts)です。

| 操作 | 入力と結果 |
| --- | --- |
| `GET /health` | API の稼働状態とモード。 |
| `POST /v1/auth/signup`、`POST /v1/auth/login`、`POST /v1/auth/logout` | ローカル認証。登録・ログインはメールとパスワードでセッションを取得し、ログアウトは本人のトークンを失効させる。 |
| `GET /v1/me`、`PUT /v1/me` | 本人のニックネーム・自己紹介と、任意の性別（`male`、`female`、`other`、`undisclosed`、`null`）、異性限定（`oppositeGenderOnly`）、女性主導モード（`femaleLedMatching`）、恋愛への積極度（`datingIntentionLevel`、1〜4 または `null`）を扱う。PUT で省略した設定は保存済みの値を維持する。どちらもプロフィールに、最近30日でいちばん多くチェックインした公開地点の種類 `frequentPlaceKind`（なければ null）を添えて返す。破棄した滞在と6時間を超えた滞在は集計から外す。進行中の滞在はサーバー時計で判定する。候補と会話一覧の相手のプロフィールにも同じ値が入る。 |
| `GET /v1/places`、`GET /v1/visits/active` | 地点一覧、または現在の滞在。 |
| `POST /v1/places/nearby` | アプリは検索中心の緯度・経度を JSON 本文の `{ latitude, longitude }` に数値で送る。周辺1 km以内の名前付き施設を最大40件返す。取得できない場合は503 `PLACES_UNAVAILABLE`。従来の GET も緯度・経度のクエリで同じ結果を返す。 |
| `POST /v1/places/from-facility` | `{ providerId }` の施設をサーバー側で検証して登録し、201で `Place` を返す。座標や名称を端末から指定することはできない。同じ施設IDの再送・別利用者の選択は同じ地点になる。両施設APIは一人毎分20要求まで。 |
| `POST /v1/places` | ログインしたユーザーが名前と座標を指定して地点を登録する。旧版 APK の半径指定にも対応し、201 で半径 75 m の公開地点を返す。同一 ID・同一登録内容の再送は同じ地点を返し、内容が異なると 409 になる。[入力と初期値](../shared/contracts.ts) |
| `GET /v1/places/:placeId/letters`、`POST /v1/places/:placeId/letters` | 有効な同一地点の滞在を確認して一覧取得・投稿。POST は `{ content, arSlot? }`（本文200文字以内、`arSlot` は AR の糸に結ぶ位置 0〜59 または null。検討中）で201。一覧と詳細の手紙には `arSlot` が付きます。 |
| `GET /v1/me/letters` | 本人の置き手紙を公開期限・チェックインに関係なく取得。 |
| `GET /v1/letters/:id`、`DELETE /v1/letters/:id` | 詳細は `{ letter, replies, canReply }`。作者は常時閲覧可能。他人は公開中かつ同一地点の有効な滞在が必要。DELETE は作者限定で204。 |
| `GET /v1/letters/:id/replies`、`POST /v1/letters/:id/replies` | GET は詳細と同じ権限。POST は作者も含め同一地点の有効な滞在と公開期間を検証し、`{ content }` で201。 |
| `POST /v1/visits`、`PUT /v1/visits/:id/checkout` | 地点と座標、要求 ID で開始し、本人の滞在 ID で終了する。終了時の `discard: true` または上限超過で集計対象外となり、応答の `discarded` が true になる。 |
| `GET /v1/candidates`、`PUT /v1/candidates/:personId/consent` | 候補を取得し、自分の同意を記録する。両者の同意がそろうと会話 ID が返る。 |
| `GET /v1/candidates/:personId` | 一覧と同じ公開条件で詳細を取得。許可前・取り消し後の男性側は404 `NOT_A_CANDIDATE`。 |
| `DELETE /v1/candidates/:personId/consent` | 女性主導モードの本人が未成立の許可を取り消す。204。対象外・成立済みは404 `NOT_A_CANDIDATE`。通知しない。 |
| `GET /v1/conversations` | 本人が参加している会話の一覧。 |
| `GET /v1/conversations/:id/footprints` | 参加者が地点・日付ごとの足跡を古い順に取得。すれ違いが成立した各人の滞在に対応する公開中の原文と、生成済みの共通点があれば返す。 |
| `GET /v1/conversations/:id/footprints/:placeId/:localDate/summary` | 参加者が1枚のカードについて共通点を取得。一覧にある `summaryVersion` をクエリ `version` に渡せる。原文の変更・期限切れや生成不可の場合は `summary: null`。非参加者は両操作とも `CONVERSATION_NOT_FOUND`。 |
| `GET /v1/conversations/:id/messages`、`POST /v1/conversations/:id/messages` | 参加者が履歴をページ単位で取得する。送信は要求 ID と本文を渡し、保存されたメッセージを受け取る。 |

認証・入力エラー、候補資格、会話参加者に関する挙動を確認するには [API テスト](../server/enishi.test.ts) を参照してください。

男性・女性以外の性別で異性限定を有効にした場合や、異性限定が無効な間に積極度を変更した場合は 400 を返します。性別だけを変更して異性限定の条件から外れた場合は、自動で OFF にします。候補の一覧・詳細・同意には双方の設定を適用し、女性の異性限定と女性主導モードがともに ON なら男性側への表示に女性の許可が必要です。本人の異性限定が無効な間、他者に返す候補・会話のプロフィールから積極度を除きます。[設定ごとの表示条件](MATCHING-PREFERENCES.md)
