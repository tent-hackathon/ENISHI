-- L3 — GEB
-- Input: 登録済み地点の半径と、以前の 20 m・40 m・50 m の制約。
-- Output: すべての地点のチェックイン半径、列の既定値、制約を 75 m に統一する。
-- Pos: [L2](../L2.md) 会場のチェックイン半径を更新するマイグレーション。
-- Effects/Dependencies: enishi_places の半径を更新し、地点 ID・座標・滞在の参照先を維持する。
begin;

alter table public.enishi_places
  drop constraint if exists enishi_places_checkin_radius,
  drop constraint if exists enishi_places_checkin_radius_40,
  drop constraint if exists enishi_places_checkin_radius_50,
  drop constraint if exists enishi_places_checkin_radius_75;
update public.enishi_places set radius_meters = 75 where radius_meters <> 75;
alter table public.enishi_places
  alter column radius_meters set default 75,
  add constraint enishi_places_checkin_radius_75 check (radius_meters = 75);

commit;
