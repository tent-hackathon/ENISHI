-- L3 — GEB
-- Input: Existing matching preferences.
-- Output: Four gender choices and opposite-gender preference.
-- Pos: [L2](../L2.md) Additive matching migration.
-- Effects/Dependencies: Preserves profiles, consent and conversations.
begin;
alter table public.enishi_profiles
  drop constraint enishi_profiles_gender_check,
  add constraint enishi_profiles_gender_check check (gender in ('male', 'female', 'other', 'undisclosed')),
  add column opposite_gender_only boolean not null default false,
  add constraint enishi_profiles_opposite_gender_check check
    (not opposite_gender_only or (gender is not null and gender in ('male', 'female')));
commit;
