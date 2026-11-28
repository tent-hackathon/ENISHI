-- L3 — GEB
-- Input: 半径 20 m に統一済みの公開地点と、その制約。
-- Output: すべての地点で半径 40 m のチェックイン条件と今後の登録用制約。
-- Pos: [L2](../L2.md) 屋内の測位誤差に合わせたチェックイン半径の拡大。
-- Effects/Dependencies: 地点 ID・座標・滞在履歴を維持し、20 m の制約を外して半径と列の既定値・制約を更新する。
begin;

alter table public.enishi_places drop constraint if exists enishi_places_checkin_radius;
update public.enishi_places set radius_meters = 40 where radius_meters <> 40;
alter table public.enishi_places alter column radius_meters set default 40;
alter table public.enishi_places add constraint enishi_places_checkin_radius_40 check (radius_meters = 40);

commit;
