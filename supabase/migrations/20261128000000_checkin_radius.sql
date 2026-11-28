-- L3 — GEB
-- Input: 既存の公開地点と判定半径。
-- Output: すべての地点で半径 20 m のチェックイン条件と今後の登録用制約。
-- Pos: [L2](../L2.md) チェックイン半径の統一。
-- Effects/Dependencies: 地点 ID・座標・滞在履歴を維持し、半径と列の既定値・制約を更新する。
begin;

update public.enishi_places set radius_meters = 20 where radius_meters <> 20;
alter table public.enishi_places alter column radius_meters set default 20;
alter table public.enishi_places add constraint enishi_places_checkin_radius check (radius_meters = 20);

commit;
