/*
# Migration v2.2: ho tro duong ong du lieu (Buoc 3a)
Chay SAU 3 file truoc. Chay lai khong loi.
*/
create table if not exists fixtures_cache (
  provider text not null,                         -- apifootball | footballdata
  provider_fixture_id text not null,
  league_code text not null,
  season text not null,
  kickoff_utc timestamptz not null,
  status text not null,                           -- NS | LIVE | FT | PST | CANC (da chuan hoa)
  home_name text not null, away_name text not null,
  home_club_id text, away_club_id text,           -- null neu chua ghep duoc ten CLB
  goals_home int, goals_away int,
  updated_at timestamptz default now(),
  primary key (provider, provider_fixture_id)
);
create index if not exists idx_fixtures_league_time on fixtures_cache (league_code, kickoff_utc);

create table if not exists scan_log (
  match_id text not null,
  stage text not null check (stage in ('G1','G2A','G2B','G3A','G3B','G4A','G4B')),
  scheduled_for timestamptz,
  done_at timestamptz,
  ok boolean,
  note text,
  primary key (match_id, stage)
);

create table if not exists api_usage (
  usage_date date not null,                       -- ngay UTC (API-Football dat lai luc 00:00 UTC)
  provider text not null,
  requests int not null default 0,
  primary key (usage_date, provider)
);

create table if not exists team_aliases_pending (
  alias text not null, provider text not null, league_code text,
  seen_count int not null default 1, last_seen timestamptz default now(),
  primary key (alias, provider)
);

do $$
declare t text;
begin
  foreach t in array array['fixtures_cache','scan_log','api_usage','team_aliases_pending'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;
