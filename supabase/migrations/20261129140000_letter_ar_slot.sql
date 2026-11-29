-- L3 — GEB
-- Input: 既存の置き手紙。
-- Output: AR の糸のどこに結んだか（0〜59、未指定は null）。
-- Pos: [L2](../L2.md) 置き手紙の AR 表示（検討中）の追加列。
-- Effects/Dependencies: 既存の置き手紙は null のまま残す。仮想の糸の上の位置で、書き手の位置情報ではない。
begin;
alter table public.enishi_letters
  add column ar_slot smallint check (ar_slot between 0 and 59);
commit;
