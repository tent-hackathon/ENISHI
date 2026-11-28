# ENISHI の技術スタック

周辺施設はサーバーから [Geoapify Places API](https://apidocs.geoapify.com/docs/places/)で取得します。APIキーを端末へ渡さず、施設IDを共通の地点IDに変換して既存のチェックイン・すれ違い処理につなぎます。[施設サービス](../server/facilities.ts)

スマートフォンと PC のブラウザーで同じ画面を使い、PC だけでも二つのアカウントで試せる構成です。

| 技術 | 採用理由と ENISHI での役割 |
| --- | --- |
| React Native / Expo | iOS・Android・Web で画面を共有し、端末での測位や各プラットフォームへのビルドを扱います。[Expo Web](https://docs.expo.dev/workflow/web/) · [Expo Location](https://docs.expo.dev/versions/latest/sdk/location/) |
| react-native-maps | スマホのチェックイン画面でネイティブ地図、選べる地点ピン、半径 200 m の円を表示します。標準プロバイダーは iOS が Apple Maps、Android が Google Maps です。Expo Go でも利用できます。GPS の取得と距離判定はクライアント・API が担当します。[ネイティブ地図](../client/PlaceMap.tsx) · [Expo の利用手順](https://docs.expo.dev/versions/latest/sdk/map-view/) |
| Leaflet | Web 専用の地図で同じ地点・選択状態を表示し、背景タイルは OpenStreetMap から取得します。Metro がプラットフォーム別の実装を選ぶため、ネイティブでは Leaflet や Expo DOM を使いません。[Web 地図](../client/PlaceMap.web.tsx) |
| TypeScript / Zod | 画面と API が型を共有し、サーバーに届く値を実行時にも検証します。[共有契約](../shared/L2.md) |
| Node.js / Express | 端末によらず同じルールで操作を判定できるよう、認証済みの操作と業務処理を HTTP API にまとめます。 |
| PostgreSQL | 関連するデータの更新をトランザクションで一緒に確定し、一意制約で重複を防ぎます。[DB の責務と権限](../supabase/L2.md) |
| Supabase | チーム環境で PostgreSQL を使い、Auth による本人確認と Realtime による新着通知も利用します。 |
| PGlite | チームのサービスに接続する前から、PC 単体で同じ業務用 SQL を使って開発できます。ローカル認証と定期取得で二人の操作を確認します。 |

モジュール間のつながりは[プロジェクト地図](../L1.md)、環境の切り替えは[起動手順](../README.md)を参照してください。
