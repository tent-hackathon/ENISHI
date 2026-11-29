# HTTP 操作一覧

モジュールごとの責務と読み順は [L1](../L1.md)、型の変更に伴う確認先は[共有契約の地図](../shared/L2.md)にあります。パスと HTTP ステータスの実装は [Express ルーター](../server/app.ts)、呼び出し元は [API クライアント](../client/api.ts)です。

| 操作 | 入力と結果 |
| --- | --- |
| `GET /health` | API の稼働状態とモード。 |
| `POST /v1/auth/signup`、`POST /v1/auth/login`、`POST /v1/auth/logout` | ローカル認証。登録・ログインはメールとパスワードでセッションを取得し、ログアウトは本人のトークンを失効させる。 |
| `GET /v1/me`、`PUT /v1/me` | 本人の基本情報。nickname・bioに加え、gender（female/male/null）、femaleLedMatching（boolean）、datingIntentionLevel（1〜4/null）を保存。追加項目の省略は既存値を保持する。 |
| `GET /v1/places`、`GET /v1/visits/active` | 地点一覧、または現在の滞在。 |
| `POST /v1/places/nearby` | アプリは検索中心の緯度・経度を JSON 本文の `{ latitude, longitude }` に数値で送る。周辺1 km以内の名前付き施設を最大40件返す。取得できない場合は503 `PLACES_UNAVAILABLE`。従来の GET も緯度・経度のクエリで同じ結果を返す。 |
| `POST /v1/places/from-facility` | `{ providerId }` の施設をサーバー側で検証して登録し、201で `Place` を返す。座標や名称を端末から指定することはできない。同じ施設IDの再送・別利用者の選択は同じ地点になる。両施設APIは一人毎分20要求まで。 |
| `POST /v1/places` | ログインしたユーザーが名前と座標を指定して地点を登録する。旧版 APK の半径指定にも対応し、201 で半径 20 m の公開地点を返す。同一 ID・同一登録内容の再送は同じ地点を返し、内容が異なると 409 になる。[入力と初期値](../shared/contracts.ts) |
| `GET /v1/places/:placeId/letters`、`POST /v1/places/:placeId/letters` | 有効な同一地点の滞在を確認して一覧取得・投稿。POST は `{ content }`（200文字以内）で201。 |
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

`GET/PUT /v1/me` は `gender`（male/female/other/undisclosed/null）、`oppositeGenderOnly`、`femaleLedMatching`、`datingIntentionLevel` を扱います。省略値は維持し、性別変更で異性限定を維持できなければOFFにします。不適格なONとOFF時の積極度変更は400です。候補一覧・詳細・同意は双方の異性限定条件を検証し、女性の異性限定と女性主導がともにONなら公開許可を要求します。積極度の非公開時は候補・会話のprofileからキーを除外します。
