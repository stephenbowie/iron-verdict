-- Iron Verdict: accounts, public lobby, match history and ranking.
-- Paste this whole file into Supabase > SQL Editor and press Run. Safe to run again.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null,
  rating int not null default 1000,
  wins int not null default 0,
  losses int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username on public.profiles (lower(username));

create table if not exists public.rooms (
  host uuid primary key default auth.uid() references public.profiles on delete cascade,
  peer_id text not null check (char_length(peer_id) <= 60),
  mode text not null check (char_length(mode) <= 20),
  theme text not null check (char_length(theme) <= 20),
  players int not null default 1 check (players between 1 and 8),
  updated_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key,
  mode text,
  theme text,
  status text not null default 'open' check (status in ('open', 'rated', 'void')),
  winner_team int,
  created_at timestamptz not null default now(),
  first_report timestamptz
);

create table if not exists public.match_players (
  match_id uuid not null references public.matches on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  team int not null check (team between 0 and 7),
  nation text,
  reported_winner int,
  forfeit boolean not null default false,
  last_seen timestamptz not null default now(),
  result text check (result in ('win', 'loss')),
  rating_before int,
  rating_after int,
  primary key (match_id, user_id)
);
create index if not exists match_players_user on public.match_players (user_id);

-- A profile is created for every new account.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  name text := coalesce(new.raw_user_meta_data ->> 'username', '');
begin
  if name !~ '^[A-Za-z0-9_]{3,20}$' then name := 'Commander'; end if;
  if exists (select 1 from profiles where lower(username) = lower(name)) then
    name := left(name, 14) || '_' || left(replace(new.id::text, '-', ''), 5);
  end if;
  insert into profiles (id, username) values (new.id, name);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Who may see and change what. Ratings and results change only through the functions below.
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (true);
drop policy if exists rooms_read on public.rooms;
create policy rooms_read on public.rooms for select to authenticated using (true);
drop policy if exists rooms_insert on public.rooms;
create policy rooms_insert on public.rooms for insert to authenticated with check (host = auth.uid());
drop policy if exists rooms_update on public.rooms;
create policy rooms_update on public.rooms for update to authenticated using (host = auth.uid()) with check (host = auth.uid());
drop policy if exists rooms_delete on public.rooms;
create policy rooms_delete on public.rooms for delete to authenticated using (host = auth.uid());
drop policy if exists matches_read on public.matches;
create policy matches_read on public.matches for select to authenticated using (true);
drop policy if exists match_players_read on public.match_players;
create policy match_players_read on public.match_players for select to authenticated using (true);

-- Lists rooms seen in the last 30 seconds (server clock, so player clocks don't matter).
create or replace function public.open_rooms()
returns table (peer_id text, mode text, theme text, players int, username text, rating int)
language sql security definer set search_path = public as $$
  select r.peer_id, r.mode, r.theme, r.players, p.username, p.rating
  from rooms r join profiles p on p.id = r.host
  where r.updated_at > now() - interval '30 seconds' and r.host <> auth.uid()
  order by r.updated_at desc limit 50;
$$;

create or replace function public.touch_room() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists rooms_touch on public.rooms;
create trigger rooms_touch before insert or update on public.rooms
  for each row execute function public.touch_room();

-- Each player enrols themselves, so nobody can be added to a match by someone else.
create or replace function public.join_match(p_match uuid, p_team int, p_nation text, p_mode text, p_theme text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into matches (id, mode, theme) values (p_match, left(p_mode, 20), left(p_theme, 20)) on conflict do nothing;
  insert into match_players (match_id, user_id, team, nation)
  select p_match, auth.uid(), p_team, left(p_nation, 20)
  where exists (select 1 from matches where id = p_match and status = 'open' and first_report is null)
  on conflict do nothing;
end $$;

-- Rates a match once every player has reported or gone silent. Elo with K = 32.
create or replace function public.settle_match(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  winner int;
begin
  select * into m from matches where id = p_match and status = 'open' for update;
  if not found then return; end if;
  if exists (select 1 from match_players where match_id = p_match and reported_winner is null
             and not forfeit and last_seen > now() - interval '90 seconds') then
    return;
  end if;
  -- Disagreement, no winner, a very short game or only one side: nothing changes.
  if (select count(distinct reported_winner) from match_players where match_id = p_match) <> 1
     or (select count(distinct team) from match_players where match_id = p_match) < 2
     or coalesce(m.first_report, now()) - m.created_at < interval '2 minutes' then
    update matches set status = 'void' where id = p_match;
    return;
  end if;
  select max(reported_winner) into winner from match_players where match_id = p_match;

  update match_players mp set
    result = case when mp.team = winner and not mp.forfeit then 'win' else 'loss' end,
    rating_before = p.rating
  from profiles p where p.id = mp.user_id and mp.match_id = p_match;

  update match_players mp set rating_after = greatest(100, mp.rating_before + round(32 * (
      (case when mp.result = 'win' then 1 else 0 end) -
      1 / (1 + power(10, (coalesce((select avg(o.rating_before) from match_players o
             where o.match_id = p_match and o.team <> mp.team), mp.rating_before) - mp.rating_before) / 400.0))
    ))::int)
  where mp.match_id = p_match;

  update profiles p set
    rating = mp.rating_after,
    wins = p.wins + (mp.result = 'win')::int,
    losses = p.losses + (mp.result = 'loss')::int
  from match_players mp where mp.match_id = p_match and mp.user_id = p.id;

  update matches set status = 'rated', winner_team = winner where id = p_match;
end $$;

create or replace function public.match_beat(p_match uuid)
returns void language sql security definer set search_path = public as $$
  update match_players set last_seen = now() where match_id = p_match and user_id = auth.uid();
$$;

create or replace function public.report_match(p_match uuid, p_winner int, p_forfeit boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  update match_players set
    reported_winner = case when p_forfeit then null else p_winner end,
    forfeit = p_forfeit, last_seen = now()
  where match_id = p_match and user_id = auth.uid() and reported_winner is null and not forfeit;
  if not found then return; end if;
  if not p_forfeit then
    update matches set first_report = now() where id = p_match and first_report is null;
  end if;
  perform settle_match(p_match);
end $$;

-- Finishes matches left waiting for a player who vanished.
create or replace function public.settle_pending()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select m.id from matches m join match_players mp on mp.match_id = m.id
           where mp.user_id = auth.uid() and m.status = 'open' loop
    perform settle_match(r.id);
  end loop;
end $$;

revoke execute on function public.settle_match(uuid) from public, anon, authenticated;
revoke execute on function public.open_rooms(), public.join_match(uuid, int, text, text, text),
  public.match_beat(uuid), public.report_match(uuid, int, boolean), public.settle_pending() from public, anon;
grant execute on function public.open_rooms(), public.join_match(uuid, int, text, text, text),
  public.match_beat(uuid), public.report_match(uuid, int, boolean), public.settle_pending() to authenticated;

-- Table access for signed-in players. Row level security above still limits which rows they can touch.
grant usage on schema public to authenticated;
grant select on public.profiles, public.matches, public.match_players, public.rooms to authenticated;
grant insert, update, delete on public.rooms to authenticated;
