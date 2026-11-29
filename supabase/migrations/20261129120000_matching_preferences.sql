-- L3 — GEB
-- Input: 既存のプロフィール・同意・会話テーブル。
-- Output: 任意の性別、女性主導モード、恋愛への積極度と入力制約。
-- Pos: [L2](../L2.md) マッチング設定の追加マイグレーション。
-- Effects/Dependencies: 既存データを維持し、プロフィールと未成立の関係への直接アクセスを拒否する。
begin;
alter table public.enishi_profiles
  add column gender text check (gender in ('female', 'male')),
  add column female_led_matching boolean not null default true,
  add column dating_intention_level smallint check (dating_intention_level between 1 and 4);

-- These tables are API-only, including for Realtime subscribers.
revoke all on public.enishi_profiles, public.enishi_encounters, public.enishi_consents
  from public, anon, authenticated;
commit;
