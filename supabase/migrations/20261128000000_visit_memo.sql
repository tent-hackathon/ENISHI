-- L3 — GEB
-- Input: 滞在の破棄フラグまで適用済みのスキーマ。
-- Output: 滞在ごとの任意の置き手紙。
-- Pos: [L2](../L2.md) 置き手紙（足跡）のマイグレーション。
-- Effects/Dependencies: 滞在表に列を追加する。既存の滞在は置き手紙なしのまま残る。
begin;

alter table public.enishi_visits add column memo text
  check (memo is null or char_length(memo) between 1 and 140);

commit;
