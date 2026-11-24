-- L3 — GEB
-- Input: 初期スキーマと既存の滞在・地点。
-- Output: 滞在の破棄フラグと重複しない初期地点の半径。
-- Pos: [L2](../L2.md) 滞在と地点の更新マイグレーション。
-- Effects/Dependencies: 初期座標と半径がそのままの地点だけを更新する。
begin;

alter table public.enishi_visits add column discarded boolean not null default false;

update public.enishi_places set radius_meters = 40
where id = 'kit-dining' and latitude = 35.05021 and longitude = 135.78059 and radius_meters = 100;
update public.enishi_places set radius_meters = 30
where id = 'kit-west-gate' and latitude = 35.04967 and longitude = 135.77993 and radius_meters = 80;

commit;
