-- Thong ke phong cach tung tran (FotMob). Moi tran mot dong; chay lai file khong loi.
create table if not exists match_team_stats (
  fotmob_match_id text primary key,
  league_code text,
  match_date date not null,
  home text not null,
  away text not null,
  home_stats jsonb not null,
  away_stats jsonb not null,
  raw jsonb,
  updated_at timestamptz default now()
);
create index if not exists match_team_stats_date_idx on match_team_stats (match_date);
alter table match_team_stats enable row level security;
grant all on match_team_stats to service_role;
