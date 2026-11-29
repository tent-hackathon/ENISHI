-- L3 — GEB
-- Input: 登録済み地点の半径と、以前の 20 m または 40 m の制約。
-- Output: すべての地点のチェックイン半径、列の既定値、制約を 50 m に統一する。
-- Pos: [L2](../L2.md) 会場のチェックイン半径を更新するマイグレーション。
-- Effects/Dependencies: 地点 ID と座標を維持したまま enishi_places を更新する。
begin;

alter table public.enishi_places
  drop constraint if exists enishi_places_checkin_radius,
  drop constraint if exists enishi_places_checkin_radius_40,
  drop constraint if exists enishi_places_checkin_radius_50;
update public.enishi_places set radius_meters = 50 where radius_meters <> 50;
alter table public.enishi_places
  alter column radius_meters set default 50,
  add constraint enishi_places_checkin_radius_50 check (radius_meters = 50);

commit;
