-- L3 — GEB
-- Input: 既存のプロフィール・地点・滞在スキーマ。
-- Output: 置き手紙と返信、制約、索引、API 専用の権限。
-- Pos: [L2](../L2.md) 置き手紙の永続化。
-- Effects/Dependencies: 既存テーブルを参照し、親の削除で返信を削除する。直接クライアントアクセスは拒否する。
begin;

create table public.enishi_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.enishi_profiles(user_id) on delete cascade,
  place_id text not null references public.enishi_places(id),
  content text not null check (char_length(content) between 1 and 200
    and btrim(content, U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff') <> ''),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  check (expires_at = created_at + interval '168 hours')
);
create index enishi_letters_place_order on public.enishi_letters(place_id, created_at desc, id desc);
create index enishi_letters_owner_order on public.enishi_letters(user_id, created_at desc, id desc);
create index enishi_letters_expiry on public.enishi_letters(expires_at);

create table public.enishi_letter_replies (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.enishi_letters(id) on delete cascade,
  user_id uuid not null references public.enishi_profiles(user_id) on delete cascade,
  content text not null check (char_length(content) between 1 and 200
    and btrim(content, U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff') <> ''),
  created_at timestamptz not null default clock_timestamp()
);
create index enishi_letter_replies_order on public.enishi_letter_replies(letter_id, created_at, id);
create index enishi_letter_replies_user on public.enishi_letter_replies(user_id);

-- API-only, like visits/consents. No SELECT policy or client write grant:
-- the server checks current DB visits, expiry and ownership on every operation.
alter table public.enishi_letters enable row level security;
alter table public.enishi_letter_replies enable row level security;
revoke all on public.enishi_letters, public.enishi_letter_replies from public, anon, authenticated;

commit;
