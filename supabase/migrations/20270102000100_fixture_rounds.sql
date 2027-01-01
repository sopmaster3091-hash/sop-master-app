-- So vong dau (matchday tu football-data.org), dung cho CT6. Chay lai nhieu lan khong sao.
create table if not exists public.fixture_rounds (
  league_code text not null,
  season text not null,
  home_club_id text not null,
  away_club_id text not null,
  matchday integer not null,
  primary key (league_code, season, home_club_id, away_club_id)
);
alter table public.fixture_rounds enable row level security;
