-- Local only. Recreates the role names and auth.uid() contract needed to run
-- the production migration and exercise its policies in a disposable database.
begin;

do $local$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end
$local$;

create schema if not exists auth;
create or replace function auth.uid() returns uuid
  language sql stable
  as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
grant usage on schema auth to authenticated;

create schema if not exists enishi_local_auth;
revoke all on schema enishi_local_auth from public;

create table if not exists enishi_local_auth.accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null
);

create table if not exists enishi_local_auth.sessions (
  token_hash text primary key,
  user_id uuid not null references enishi_local_auth.accounts(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists enishi_local_session_expiry on enishi_local_auth.sessions(expires_at);

commit;
