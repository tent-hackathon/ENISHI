# HTTP 操作一覧

モジュールごとの責務と読み順は [L1](../L1.md)、型の変更に伴う確認先は[共有契約の地図](../shared/L2.md)にあります。パスと HTTP ステータスの実装は [Express ルーター](../server/app.ts)、呼び出し元は [API クライアント](../client/api.ts)です。

| 操作 | 入力と結果 |
| --- | --- |
| `GET /health` | API の稼働状態とモード。 |
| `POST /v1/auth/signup`、`POST /v1/auth/login`、`POST /v1/auth/logout` | ローカル認証。登録・ログインはメールとパスワードでセッションを取得し、ログアウトは本人のトークンを失効させる。 |
| `GET /v1/me`、`PUT /v1/me` | 本人の基本情報。PUT はニックネームと自己紹介を保存する。 |
| `GET /v1/places`、`GET /v1/visits/active` | 地点一覧、または現在の滞在。 |
| `POST /v1/visits`、`PUT /v1/visits/:id/checkout` | 地点と座標、要求 ID で開始し、本人の滞在 ID で終了する。終了時の `discard: true` または上限超過で集計対象外となり、応答の `discarded` が true になる。 |
| `PUT /v1/visits/:id/memo` | 本人の滞在に置き手紙（`memo`、前後の空白を除いて 140 文字まで）を保存し、更新後の滞在を返す。空文字で削除する。他人の滞在は `VISIT_NOT_FOUND`。 |
| `GET /v1/candidates`、`PUT /v1/candidates/:personId/consent` | 候補を取得し、自分の同意を記録する。両者の同意がそろうと会話 ID が返る。 |
| `GET /v1/conversations` | 本人が参加している会話の一覧。 |
| `GET /v1/conversations/:id/footprints` | 参加者が、相手とのすれ違い（地点・日本時間の日付・時間帯）と、重なった滞在に残した二人の置き手紙（`mine`・`theirs`）を古い順に取得する。参加者以外は `CONVERSATION_NOT_FOUND`。 |
| `GET /v1/conversations/:id/messages`、`POST /v1/conversations/:id/messages` | 参加者が履歴をページ単位で取得する。送信は要求 ID と本文を渡し、保存されたメッセージを受け取る。 |

認証・入力エラー、候補資格、会話参加者に関する挙動を確認するには [API テスト](../server/enishi.test.ts) を参照してください。
