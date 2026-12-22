-- Iron Verdict user admin. Run after schema.sql. Safe to run again.
-- Access is decided here in the database, not by hiding the page.

create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.admins enable row level security;   -- no policies: players can't read or change it
revoke all on public.admins from anon, authenticated;

create or replace function public.require_admin() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from admins where user_id = auth.uid()) then
    raise exception 'Not an admin account.' using errcode = '42501';
  end if;
end $$;

create or replace function public.admin_players()
returns table (id uuid, email text, username text, created_at timestamptz, verified boolean,
               last_sign_in timestamptz, blocked boolean, is_admin boolean,
               rating int, wins int, losses int, games bigint)
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  return query
    select u.id, u.email::text, p.username, u.created_at, u.email_confirmed_at is not null,
           u.last_sign_in_at, coalesce(u.banned_until > now(), false),
           exists (select 1 from admins a where a.user_id = u.id),
           p.rating, p.wins, p.losses,
           (select count(*) from match_players mp where mp.user_id = u.id)
    from auth.users u left join profiles p on p.id = u.id
    order by u.created_at desc;
end $$;

-- action: block | unblock | reset | delete. Admin accounts are protected from all but reset.
create or replace function public.admin_action(p_user uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  if p_action <> 'reset' and exists (select 1 from admins where user_id = p_user) then
    raise exception 'Admin accounts cannot be blocked or deleted here.';
  end if;
  if p_action = 'block' then
    update auth.users set banned_until = now() + interval '100 years' where id = p_user;
    delete from rooms where host = p_user;
  elsif p_action = 'unblock' then
    update auth.users set banned_until = null where id = p_user;
  elsif p_action = 'reset' then
    update profiles set rating = 1000, wins = 0, losses = 0 where id = p_user;
  elsif p_action = 'delete' then
    delete from auth.users where id = p_user;
  else
    raise exception 'Unknown action.';
  end if;
end $$;

revoke execute on function public.require_admin() from public, anon, authenticated;
revoke execute on function public.admin_players(), public.admin_action(uuid, text) from public, anon;
grant execute on function public.admin_players(), public.admin_action(uuid, text) to authenticated;

-- Anonymous usage counter. Anyone may add a row through log_play; only admins can read the totals.
create table if not exists public.plays (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('visit', 'solo', 'online')),
  created_at timestamptz not null default now()
);
create index if not exists plays_created on public.plays (created_at);
alter table public.plays enable row level security;   -- no policies: nobody reads it directly
revoke all on public.plays from anon, authenticated;

create or replace function public.log_play(p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_kind in ('visit', 'solo', 'online') then insert into plays (kind) values (p_kind); end if;
end $$;
revoke execute on function public.log_play(text) from public;
grant execute on function public.log_play(text) to anon, authenticated;

-- Rolling 24 hours, 7 days and 30 days: visits and games started (solo + online).
drop function if exists public.admin_game_counts();
create or replace function public.admin_game_counts()
returns table (period text, visits bigint, games bigint)
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  return query
    select p.label, count(*) filter (where k.kind = 'visit'), count(*) filter (where k.kind <> 'visit')
    from (values ('day', interval '1 day'), ('week', interval '7 days'), ('month', interval '30 days')) as p(label, span)
    left join plays k on k.created_at > now() - p.span
    group by p.label;
end $$;
revoke execute on function public.admin_game_counts() from public, anon;
grant execute on function public.admin_game_counts() to authenticated;
