-- L3 — GEB
-- Input: 既存プロフィールと会話スキーマ。
-- Output: 初期 OFF の公開設定、匿名識別用の秘密値、ブロック関係。
-- Pos: [L2](../L2.md) 段階公開とアクセス制御。
-- Effects/Dependencies: 既存データを維持し、直接アクセスとブロック後の Realtime 読み出しを制限する。
begin;
alter table public.enishi_profiles
  add column if not exists disclosure jsonb not null default '{"habits":false,"nickname":false,"bio":false,"details":false}',
  add column if not exists anonymous_secret uuid not null default gen_random_uuid();
create table if not exists public.enishi_blocks (
  blocker uuid not null references public.enishi_profiles(user_id) on delete cascade,
  blocked uuid not null references public.enishi_profiles(user_id) on delete cascade,
  primary key (blocker, blocked), check (blocker <> blocked)
);
alter table public.enishi_blocks enable row level security;
revoke all on public.enishi_blocks from public, anon, authenticated;
create or replace function public.enishi_pair_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.enishi_blocks where
    (blocker = a and blocked = b) or (blocker = b and blocked = a));
$$;
revoke all on function public.enishi_pair_blocked(uuid, uuid) from public, anon, authenticated;
-- Only the current participant may use this policy helper.
create or replace function public.enishi_visible_pair(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() in (a, b) and not public.enishi_pair_blocked(a, b);
$$;
revoke all on function public.enishi_visible_pair(uuid, uuid) from public, anon;
grant execute on function public.enishi_visible_pair(uuid, uuid) to authenticated;
alter policy enishi_conversation_participants on public.enishi_conversations
  using (public.enishi_visible_pair(user_a, user_b));
create index if not exists enishi_visits_profile_summary on public.enishi_visits(user_id, checked_out_at) where not discarded;
commit;
