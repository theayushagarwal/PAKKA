-- Pakka: shared sign-up lists. Safe to run again.
-- The app can only call the functions at the bottom. It cannot touch the tables.

create table if not exists lists (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                     -- the unguessable part of the link
  owner text not null,                           -- the organiser: hash of their phone key, or their account
  title text not null check (length(title) between 1 and 80),
  note text not null default '' check (length(note) <= 300),
  slots int check (slots between 1 and 1000),    -- empty means no limit
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
alter table lists add column if not exists login_only boolean not null default false; -- only people with a Google login can join
create index if not exists lists_owner on lists (owner, created_at);

create table if not exists entries (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists (id) on delete cascade,
  person text not null,                          -- hash of this person's phone key, or their account
  name text not null check (length(name) between 1 and 60),
  name_key text not null generated always as (lower(name)) stored,
  status text not null check (status in ('confirmed', 'waiting')),
  turn bigint generated always as identity,      -- who came first
  joined_at timestamptz not null default now(),
  unique (list_id, person),                      -- one entry per phone, however often they tap
  unique (list_id, name_key)                     -- one entry per name
);
create index if not exists entries_order on entries (list_id, status, turn);
create index if not exists entries_person on entries (person);

alter table lists enable row level security;
alter table entries enable row level security;

create schema if not exists private;
revoke all on schema private from public;

-- Errors the app may show as they are. The hint is a short code for the app.
create or replace function private.stop(code text, message text) returns void language plpgsql as $$
begin raise exception '%', message using errcode = 'P0001', hint = code; end $$;

create or replace function private.phone(key text) returns text language sql immutable as $$
  select encode(sha256(convert_to(key, 'UTF8')), 'hex')
$$;

-- The Google account behind this request, if there is one. Supabase has already
-- checked the login. Other kinds of account, such as made-up emails, do not count.
create or replace function private.account() returns uuid language sql stable as $$
  select auth.uid() where nullif(current_setting('request.jwt.claims', true), '')::json #>> '{app_metadata,provider}' = 'google'
$$;

-- Who is asking: the account when logged in, otherwise the phone.
create or replace function private.who(key text) returns text language plpgsql stable as $$
begin
  if key is null or key !~ '^[0-9a-f]{64}$' then
    raise exception 'This phone has no valid key. Reopen the app.' using errcode = 'P0001', hint = 'bad_key';
  end if;
  return coalesce('account:' || private.account(), private.phone(key));
end $$;

-- Trims, joins repeated spaces and drops invisible characters, so " Asha  Rao" and "Asha Rao" match.
create or replace function private.tidy(value text) returns text language sql immutable as $$
  select coalesce(btrim(regexp_replace(regexp_replace(normalize(left(value, 1000), NFKC), '[\u00AD\u034F\u115F\u1160\u17B4\u17B5\u180E\u2800\u3164\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', '', 'g'), '\s+', ' ', 'g')), '')
$$;

create or replace function private.clean_name(value text) returns text language plpgsql immutable as $$
declare n text := private.tidy(value);
begin
  if n = '' then perform private.stop('no_name', 'Type your name first.'); end if;
  if length(n) > 60 then perform private.stop('long_name', 'Use a name of 60 letters or fewer.'); end if;
  return n;
end $$;

-- Every change to a list first locks its row. Changes to one list therefore
-- happen one at a time, and different lists never wait for each other.
create or replace function private.lock_list(p_code text) returns public.lists language plpgsql as $$
declare l public.lists;
begin
  select * into l from public.lists where code = p_code for update;
  if not found then perform private.stop('no_list', 'This list does not exist. Check the link.'); end if;
  return l;
end $$;

-- Gives free places to whoever has waited longest. The caller holds the lock.
create or replace function private.fill(p_list uuid) returns void language plpgsql as $$
declare free int;
begin
  select case when l.slots is null then null
    else l.slots - (select count(*) from public.entries e where e.list_id = l.id and e.status = 'confirmed') end
    into free from public.lists l where l.id = p_list;
  if free is null or free > 0 then
    update public.entries set status = 'confirmed' where id in (
      select id from public.entries where list_id = p_list and status = 'waiting' order by turn limit free);
  end if;
end $$;

create or replace function private.show(p_list uuid, p_who text) returns json language sql stable as $$
  select json_build_object(
    'code', l.code, 'title', l.title, 'note', l.note, 'slots', l.slots, 'closed', l.closed, 'loginOnly', l.login_only,
    'owner', l.owner = p_who,
    'entries', coalesce((
      select json_agg(json_build_object('id', e.id, 'name', e.name, 'status', e.status, 'mine', e.person = p_who, 'joinedAt', e.joined_at)
        order by e.status, e.turn)               -- "confirmed" sorts before "waiting"
      from public.entries e where e.list_id = l.id), '[]'::json))
  from public.lists l where l.id = p_list
$$;

-- Tells open phones that something changed. It carries no names: each phone
-- then asks for the list itself. If it fails, phones still check on their own.
-- One message per change is enough, even when 200 waiting people move up together.
create or replace function private.announce() returns trigger language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if tg_table_name = 'lists' then c := coalesce(new.code, old.code);
  else select code into c from public.lists where id = coalesce(new.list_id, old.list_id); end if;
  if c is not null and current_setting('pakka.told', true) is distinct from c then
    perform set_config('pakka.told', c, true);
    begin
      perform realtime.send('{}'::jsonb, 'changed', 'list:' || c, false);
    exception when others then null;
    end;
  end if;
  return null;
end $$;
drop trigger if exists announce_entries on entries;
create trigger announce_entries after insert or update or delete on entries for each row execute function private.announce();
drop trigger if exists announce_lists on lists;
create trigger announce_lists after update or delete on lists for each row execute function private.announce();

-- What the app can do ------------------------------------------------------

drop function if exists public.create_list(text, text, text, int);
create or replace function public.create_list(p_key text, p_title text, p_note text default '', p_slots int default null, p_login_only boolean default false)
returns json language plpgsql security definer set search_path = '' as $$
declare me text := private.who(p_key); t text := private.tidy(p_title); new_id uuid;
begin
  if t = '' or length(t) > 80 then perform private.stop('title', 'Give the list a title of 1 to 80 letters.'); end if;
  if length(coalesce(p_note, '')) > 300 then perform private.stop('note', 'Keep the details under 300 letters.'); end if;
  if p_slots is not null and p_slots not between 1 and 1000 then perform private.stop('slots', 'Places must be between 1 and 1000.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(me, 0));
  if (select count(*) from public.lists where owner = me and created_at > now() - interval '1 day') >= 30 then
    perform private.stop('too_many', 'You have made 30 lists today. Try again tomorrow.');
  end if;
  insert into public.lists (code, owner, title, note, slots, login_only)
    values (substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), me, t, btrim(coalesce(p_note, '')), p_slots, coalesce(p_login_only, false))
    returning id into new_id;
  return private.show(new_id, me);
end $$;

create or replace function public.get_list(p_key text, p_code text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare found_id uuid;
begin
  select id into found_id from public.lists where code = p_code;
  if found_id is null then perform private.stop('no_list', 'This list does not exist. Check the link.'); end if;
  return private.show(found_id, private.who(p_key));
end $$;

create or replace function public.my_lists(p_key text)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
    select l.code, l.title, l.slots, l.closed, l.created_at, l.owner = w.me as owner, mine.status as mine,
      (select count(*) from public.entries e where e.list_id = l.id and e.status = 'confirmed') as confirmed,
      (select count(*) from public.entries e where e.list_id = l.id and e.status = 'waiting') as waiting
    from (select private.who(p_key) as me) w
    join public.lists l on l.owner = w.me or l.id in (select list_id from public.entries where person = w.me)
    left join public.entries mine on mine.list_id = l.id and mine.person = w.me
    order by l.created_at desc limit 100) x
$$;

create or replace function public.join_list(p_key text, p_code text, p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare me text := private.who(p_key); n text := private.clean_name(p_name); l public.lists := private.lock_list(p_code); taken int;
begin
  -- A second tap or a resent request finds the first entry and changes nothing.
  if exists (select 1 from public.entries where list_id = l.id and person = me) then return private.show(l.id, me); end if;
  if l.closed then perform private.stop('closed', 'The organiser has closed this list.'); end if;
  if l.login_only and private.account() is null then perform private.stop('login', 'Log in with Google to join this list.'); end if;
  if exists (select 1 from public.entries where list_id = l.id and name_key = lower(n)) then
    perform private.stop('name_taken', 'That name is already on the list. Add your surname or room number.');
  end if;
  if (select count(*) from public.entries where list_id = l.id) >= 2000 then perform private.stop('full', 'This list cannot take more names.'); end if;
  select count(*) into taken from public.entries where list_id = l.id and status = 'confirmed';
  insert into public.entries (list_id, person, name, status)
    values (l.id, me, n, case when l.slots is null or taken < l.slots then 'confirmed' else 'waiting' end);
  return private.show(l.id, me);
end $$;

create or replace function public.rename_me(p_key text, p_code text, p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare me text := private.who(p_key); n text := private.clean_name(p_name); l public.lists := private.lock_list(p_code);
begin
  if exists (select 1 from public.entries where list_id = l.id and name_key = lower(n) and person <> me) then
    perform private.stop('name_taken', 'That name is already on the list. Add your surname or room number.');
  end if;
  update public.entries set name = n where list_id = l.id and person = me;
  if not found then perform private.stop('not_in', 'You are not on this list.'); end if;
  return private.show(l.id, me);
end $$;

create or replace function public.leave_list(p_key text, p_code text)
returns json language plpgsql security definer set search_path = '' as $$
declare me text := private.who(p_key); l public.lists := private.lock_list(p_code);
begin
  delete from public.entries where list_id = l.id and person = me;
  perform private.fill(l.id);
  return private.show(l.id, me);
end $$;

create or replace function private.own_list(p_key text, p_code text) returns public.lists language plpgsql as $$
declare l public.lists := private.lock_list(p_code);
begin
  if l.owner <> private.who(p_key) then perform private.stop('not_owner', 'Only the organiser can do that.'); end if;
  return l;
end $$;

create or replace function public.remove_entry(p_key text, p_code text, p_entry uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare l public.lists := private.own_list(p_key, p_code);
begin
  delete from public.entries where id = p_entry and list_id = l.id;
  perform private.fill(l.id);
  return private.show(l.id, l.owner);
end $$;

drop function if exists public.update_list(text, text, text, text, int, boolean);
create or replace function public.update_list(p_key text, p_code text, p_title text, p_note text, p_slots int, p_closed boolean, p_login_only boolean default null)
returns json language plpgsql security definer set search_path = '' as $$
declare l public.lists := private.own_list(p_key, p_code); t text := private.tidy(p_title); taken int;
begin
  if t = '' or length(t) > 80 then perform private.stop('title', 'Give the list a title of 1 to 80 letters.'); end if;
  if length(coalesce(p_note, '')) > 300 then perform private.stop('note', 'Keep the details under 300 letters.'); end if;
  if p_slots is not null and p_slots not between 1 and 1000 then perform private.stop('slots', 'Places must be between 1 and 1000.'); end if;
  select count(*) into taken from public.entries where list_id = l.id and status = 'confirmed';
  -- Never take a place back from someone who was told they have it.
  if p_slots < taken then perform private.stop('slots_taken', taken || ' people already have a place. Remove someone first.'); end if;
  update public.lists set title = t, note = btrim(coalesce(p_note, '')), slots = p_slots, closed = coalesce(p_closed, false), login_only = coalesce(p_login_only, login_only) where id = l.id;
  perform private.fill(l.id);
  return private.show(l.id, l.owner);
end $$;

create or replace function public.delete_list(p_key text, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.lists := private.own_list(p_key, p_code);
begin delete from public.lists where id = l.id; end $$;

-- After logging in: moves what this phone made and joined to the account, so it
-- is there on the next phone too. Running it again changes nothing.
create or replace function public.link_phone(p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare me text := private.who(p_key); old text := private.phone(p_key); l uuid;
begin
  if private.account() is null then perform private.stop('login', 'Log in with Google first.'); end if;
  -- One list at a time, always in the same order, with the same lock that joining uses.
  for l in select id from public.lists where owner = old or id in (select list_id from public.entries where person = old) order by id loop
    perform 1 from public.lists where id = l for update;
    update public.lists set owner = me where id = l and owner = old;
    -- On the list twice, once by phone and once by account: the earlier entry stays.
    delete from public.entries e where e.list_id = l and e.person in (old, me)
      and exists (select 1 from public.entries o where o.list_id = l and o.person in (old, me) and o.turn < e.turn);
    update public.entries set person = me where list_id = l and person = old;
    perform private.fill(l);
  end loop;
end $$;

-- Lock the doors: no table access, and only these functions for the app's public key.
revoke all on lists, entries from anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' or (n.nspname = 'public' and p.proname in
      ('create_list','get_list','my_lists','join_list','rename_me','leave_list','remove_entry','update_list','delete_list','link_phone'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text not like 'private.%' then execute format('grant execute on function %s to anon, authenticated', f); end if;
  end loop;
end $$;
