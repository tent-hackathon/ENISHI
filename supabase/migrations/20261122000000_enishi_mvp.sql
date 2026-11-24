-- L3 — GEB
-- Input: Supabase 互換の認証ロールと auth.uid() を備えた DB。
-- Output: 業務テーブル、制約、初期地点、行レベルの権限。
-- Pos: [L2](../L2.md) ENISHI の初期業務スキーマ。
-- Effects/Dependencies: DDL と初期データを適用し、既存の Realtime publication にメッセージ表を追加する。
begin;

create table public.enishi_profiles (
  user_id uuid primary key,
  nickname text not null check (char_length(nickname) between 1 and 30),
  bio text not null check (char_length(bio) <= 160)
);

create table public.enishi_places (
  id text primary key,
  name text not null,
  description text not null,
  kind text not null check (kind in ('culture', 'dining', 'gate')),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  radius_meters integer not null check (radius_meters > 0),
  sort_order integer not null default 0,
  enabled boolean not null default true
);

-- Kyoto Institute of Technology, Matsugasaki campus. Provisional coordinates
-- and radii for field calibration. Retain IDs when editing a point.
insert into public.enishi_places
  (id, name, description, kind, latitude, longitude, radius_meters, sort_order)
values
  ('kit-library', '附属図書館', '松ヶ崎キャンパス・東部構内', 'culture', 35.050063, 135.783589, 100, 1),
  ('kit-dining', '大学会館 食堂', '松ヶ崎キャンパス・西部構内', 'dining', 35.05021, 135.78059, 100, 2),
  ('kit-west-gate', '西門', '松ヶ崎キャンパス・西部構内', 'gate', 35.04967, 135.77993, 80, 3);

create table public.enishi_visits (
  id uuid primary key,
  user_id uuid not null references public.enishi_profiles(user_id) on delete cascade,
  place_id text not null references public.enishi_places(id),
  checked_in_at timestamptz not null,
  checked_out_at timestamptz,
  check (checked_out_at is null or checked_out_at >= checked_in_at)
);
create unique index enishi_one_active_visit on public.enishi_visits(user_id)
  where checked_out_at is null;
create index enishi_visits_overlap on public.enishi_visits(place_id, checked_out_at)
  where checked_out_at is not null;

create table public.enishi_encounters (
  user_a uuid not null references public.enishi_profiles(user_id) on delete cascade,
  user_b uuid not null references public.enishi_profiles(user_id) on delete cascade,
  place_id text not null references public.enishi_places(id),
  local_date date not null,
  primary key (user_a, user_b, place_id, local_date),
  check (user_a < user_b)
);
create index enishi_encounters_user_b on public.enishi_encounters(user_b, user_a);

create table public.enishi_consents (
  user_a uuid not null references public.enishi_profiles(user_id) on delete cascade,
  user_b uuid not null references public.enishi_profiles(user_id) on delete cascade,
  user_a_agreed boolean not null default false,
  user_b_agreed boolean not null default false,
  primary key (user_a, user_b),
  check (user_a < user_b)
);

create table public.enishi_conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null,
  user_b uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (user_a, user_b),
  foreign key (user_a, user_b)
    references public.enishi_consents (user_a, user_b) on delete cascade,
  check (user_a < user_b)
);
create index enishi_conversations_user_b on public.enishi_conversations(user_b);

create table public.enishi_messages (
  id uuid primary key,
  conversation_id uuid not null references public.enishi_conversations(id) on delete cascade,
  sender_id uuid not null references public.enishi_profiles(user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index enishi_messages_order on public.enishi_messages(conversation_id, created_at desc, id desc);

alter table public.enishi_profiles enable row level security;
alter table public.enishi_places enable row level security;
alter table public.enishi_visits enable row level security;
alter table public.enishi_encounters enable row level security;
alter table public.enishi_consents enable row level security;
alter table public.enishi_conversations enable row level security;
alter table public.enishi_messages enable row level security;

revoke all on public.enishi_profiles, public.enishi_places, public.enishi_visits,
  public.enishi_encounters, public.enishi_consents, public.enishi_conversations,
  public.enishi_messages from public, anon, authenticated;
grant select on public.enishi_conversations, public.enishi_messages to authenticated;

create policy enishi_conversation_participants on public.enishi_conversations
  for select to authenticated using ((select auth.uid()) in (user_a, user_b));

create policy enishi_message_participants on public.enishi_messages
  for select to authenticated using (
    exists (
      select 1 from public.enishi_conversations c
      where c.id = enishi_messages.conversation_id
        and (select auth.uid()) in (c.user_a, c.user_b)
    )
  );

-- PGlite does not run a logical replication server. The Supabase publication
-- already exists there and is explicitly extended for INSERT events.
do $enishi$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.enishi_messages;
  end if;
end
$enishi$;

commit;
