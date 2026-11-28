-- L3 — GEB
-- Input: 既存の地点と20 mまたは40 mのチェックイン制約。
-- Output: 全地点と今後の登録地点に適用するデモ用の半径200 m。
-- Pos: [L2](../L2.md) デモ用チェックイン半径の拡大。
-- Effects/Dependencies: 地点ID・座標・滞在履歴を維持し、旧半径制約を200 mへ置き換える。
begin;

alter table public.enishi_places drop constraint if exists enishi_places_checkin_radius;
alter table public.enishi_places drop constraint if exists enishi_places_checkin_radius_40;
update public.enishi_places set radius_meters = 200 where radius_meters <> 200;
alter table public.enishi_places alter column radius_meters set default 200;
alter table public.enishi_places add constraint enishi_places_checkin_radius_200 check (radius_meters = 200);

commit;
