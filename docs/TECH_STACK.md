# ENISHI の技術スタック

スマートフォンと PC のブラウザーで同じ画面を使い、PC だけでも二つのアカウントで試せる構成です。

| 技術 | 採用理由と ENISHI での役割 |
| --- | --- |
| React Native / Expo | iOS・Android・Web で画面を共有し、端末での測位や各プラットフォームへのビルドを扱います。[Expo Web](https://docs.expo.dev/workflow/web/) · [Expo Location](https://docs.expo.dev/versions/latest/sdk/location/) |
| Leaflet / Expo DOM | 登録・プロフィール保存後のチェックイン画面に、地点と判定半径を表示します。Web と Expo アプリで同じ地図を使い、背景タイルは OpenStreetMap から取得します。GPS の取得と距離判定は既存のクライアント・API が担当します。[地図の入口](../client/PlaceMap.tsx) · [Expo DOM](https://docs.expo.dev/guides/dom-components/) |
| TypeScript / Zod | 画面と API が型を共有し、サーバーに届く値を実行時にも検証します。[共有契約](../shared/L2.md) |
| Node.js / Express | 端末によらず同じルールで操作を判定できるよう、認証済みの操作と業務処理を HTTP API にまとめます。 |
| PostgreSQL | 関連するデータの更新をトランザクションで一緒に確定し、一意制約で重複を防ぎます。[DB の責務と権限](../supabase/L2.md) |
| Supabase | チーム環境で PostgreSQL を使い、Auth による本人確認と Realtime による新着通知も利用します。 |
| PGlite | チームのサービスに接続する前から、PC 単体で同じ業務用 SQL を使って開発できます。ローカル認証と定期取得で二人の操作を確認します。 |

モジュール間のつながりは[プロジェクト地図](../L1.md)、環境の切り替えは[起動手順](../README.md)を参照してください。
