-- FTD Analytics — SCHEMA (safe to run more than once).
-- Run this first, then 002_seed.sql. The last line of this file says END OF FILE:
-- if your paste does not end with that line, it was cut off; copy again.

create extension if not exists pgcrypto;

-- ---------- access control ----------
create table if not exists team_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  created_at timestamptz not null default now()
);

create or replace function is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where user_id = auth.uid());
$$;

-- ---------- registry ----------
create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  display_name text not null unique,
  slug text not null unique,
  active boolean not null default true,
  is_tryout boolean not null default false,   -- tracked, but kept out of the six-player charts
  created_at timestamptz not null default now()
);

create table if not exists player_aliases (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id) on delete cascade,
  alias text not null,
  created_at timestamptz not null default now(),
  unique (alias)
);

create table if not exists tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kind text not null default 'scrim' check (kind in ('scrim','tournament','ranked','other')),
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now()
);

-- ---------- screenshots & OCR ----------
create table if not exists screenshots (
  id uuid primary key default gen_random_uuid(),
  file_hash text not null unique,              -- sha256 of the uploaded bytes (exact re-upload guard)
  storage_path text,
  original_name text,
  mime text,
  size_bytes integer,
  status text not null default 'processing'
    check (status in ('processing','SUCCESS','PARTIALLY_PROCESSED','NEEDS_CORRECTION','FAILED','DUPLICATE')),
  error text,
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists ocr_extractions (
  id uuid primary key default gen_random_uuid(),
  screenshot_id uuid not null references screenshots(id) on delete cascade,
  engine text not null,
  raw jsonb not null,
  normalized jsonb,
  warnings jsonb not null default '[]',
  duration_ms integer,
  created_at timestamptz not null default now()
);

-- ---------- matches ----------
create table if not exists matches (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,            -- duplicate protection across files
  screenshot_id uuid references screenshots(id) on delete set null,
  tournament_id uuid references tournaments(id) on delete set null,
  played_at timestamptz not null default now(),
  map text,
  mode text,
  perspective text check (perspective in ('TPP','FPP')),
  team_mode text check (team_mode in ('Solo','Duo','Squad')),
  placement integer check (placement between 1 and 100),
  total_teams integer check (total_teams between 1 and 100),
  status text not null check (status in ('SUCCESS','PARTIALLY_PROCESSED','NEEDS_CORRECTION')),
  provisional boolean not null default false,  -- relationship to another screenshot uncertain
  warnings jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists matches_played_at on matches (played_at desc);
create index if not exists matches_map on matches (map);

create table if not exists match_player_stats (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches(id) on delete cascade,
  player_id uuid references players(id),       -- null = IGN not matched to a registered player
  ign_raw text not null,
  alias_method text,                           -- exact / normalized / fuzzy / manual
  kills numeric, assists numeric, damage numeric,
  survival_min numeric, healed numeric, rescue numeric, recall numeric, rating numeric,
  field_status jsonb not null default '{}',    -- per field: value | missing | uncertain
  confidence jsonb not null default '{}',
  damage_share numeric, kill_share numeric, contribution numeric,
  created_at timestamptz not null default now(),
  unique (match_id, ign_raw)
);
-- one registered player at most once per match (absent players simply have no row)
create unique index if not exists mps_player_once on match_player_stats (match_id, player_id) where player_id is not null;
create index if not exists mps_player on match_player_stats (player_id);

create table if not exists corrections (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches(id) on delete cascade,
  stat_id uuid references match_player_stats(id) on delete set null,
  field text not null,
  old_value text,
  new_value text,
  corrected_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- ---------- atomic save ----------
-- One transaction: match + all player rows, or nothing.
-- If the fingerprint already exists nothing is replaced; the existing id is returned.
create or replace function ftd_save_match(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  existing uuid;
  new_id uuid;
  pl jsonb;
begin
  select id into existing from matches where fingerprint = p->>'fingerprint';
  if existing is not null then
    return jsonb_build_object('duplicate', true, 'match_id', existing);
  end if;

  insert into matches (fingerprint, screenshot_id, tournament_id, played_at, map, mode, perspective,
                       team_mode, placement, total_teams, status, provisional, warnings)
  values (
    p->>'fingerprint',
    nullif(p->>'screenshot_id','')::uuid,
    nullif(p->>'tournament_id','')::uuid,
    coalesce(nullif(p->>'played_at','')::timestamptz, now()),
    p->>'map', p->>'mode', p->>'perspective', p->>'team_mode',
    nullif(p->>'placement','')::int, nullif(p->>'total_teams','')::int,
    p->>'status', coalesce((p->>'provisional')::boolean, false),
    coalesce(p->'warnings','[]'::jsonb)
  ) returning id into new_id;

  for pl in select * from jsonb_array_elements(p->'players') loop
    insert into match_player_stats (match_id, player_id, ign_raw, alias_method,
      kills, assists, damage, survival_min, healed, rescue, recall, rating,
      field_status, confidence, damage_share, kill_share, contribution)
    values (
      new_id, nullif(pl->>'player_id','')::uuid, pl->>'ign_raw', pl->>'alias_method',
      (pl->>'kills')::numeric, (pl->>'assists')::numeric, (pl->>'damage')::numeric,
      (pl->>'survival_min')::numeric, (pl->>'healed')::numeric, (pl->>'rescue')::numeric,
      (pl->>'recall')::numeric, (pl->>'rating')::numeric,
      coalesce(pl->'field_status','{}'), coalesce(pl->'confidence','{}'),
      (pl->>'damage_share')::numeric, (pl->>'kill_share')::numeric, (pl->>'contribution')::numeric
    );
  end loop;

  return jsonb_build_object('duplicate', false, 'match_id', new_id);
end $$;

-- ---------- RLS ----------
alter table team_members enable row level security;
alter table players enable row level security;
alter table player_aliases enable row level security;
alter table tournaments enable row level security;
alter table screenshots enable row level security;
alter table ocr_extractions enable row level security;
alter table matches enable row level security;
alter table match_player_stats enable row level security;
alter table corrections enable row level security;

drop policy if exists "own membership" on team_members;
create policy "own membership" on team_members for select using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['players','player_aliases','tournaments','screenshots',
                           'ocr_extractions','matches','match_player_stats','corrections']
  loop
    execute format('drop policy if exists "member read" on %I', t);
    execute format('drop policy if exists "member insert" on %I', t);
    execute format('drop policy if exists "member update" on %I', t);
    execute format('create policy "member read" on %I for select using (is_member())', t);
    execute format('create policy "member insert" on %I for insert with check (is_member())', t);
    execute format('create policy "member update" on %I for update using (is_member()) with check (is_member())', t);
  end loop;
end $$;

-- deletes: only owners
drop policy if exists "owner delete matches" on matches;
create policy "owner delete matches" on matches for delete
  using (exists (select 1 from team_members where user_id = auth.uid() and role = 'owner'));
drop policy if exists "owner delete aliases" on player_aliases;
create policy "owner delete aliases" on player_aliases for delete
  using (exists (select 1 from team_members where user_id = auth.uid() and role = 'owner'));

drop policy if exists "owner delete players" on players;
create policy "owner delete players" on players for delete
  using (exists (select 1 from team_members where user_id = auth.uid() and role = 'owner'));

-- ---------- storage (private bucket) ----------
insert into storage.buckets (id, name, public) values ('screenshots','screenshots', false)
on conflict (id) do nothing;

drop policy if exists "members read screenshots" on storage.objects;
create policy "members read screenshots" on storage.objects for select
  using (bucket_id = 'screenshots' and is_member());
drop policy if exists "members upload screenshots" on storage.objects;
create policy "members upload screenshots" on storage.objects for insert
  with check (bucket_id = 'screenshots' and is_member());

-- END OF FILE
