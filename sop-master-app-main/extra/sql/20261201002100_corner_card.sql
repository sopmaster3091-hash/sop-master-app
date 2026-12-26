/*
# Goc + the phat (module rieng). Chay file nay trong SQL Editor cua Supabase; chay lai an toan (if not exists).
- team_corner_history: goc tung tran cua tung CLB (GD1 doc ra). Moi tran 2 dong. Nguon: football-data.co.uk (HC/AC).
- extra_odds_snapshots: gia Chap/Tai-Xiu goc va the theo moc T3H/T2H (GD2 ghi, GD3 doc). Gia thap phan; chap theo doi nha (am = nha chap).
*/
create table if not exists team_corner_history (
  team text not null,
  match_date date not null,
  opponent text not null,
  corners_for smallint not null check (corners_for between 0 and 40),
  corners_against smallint not null check (corners_against between 0 and 40),
  updated_at timestamptz default now(),
  primary key (team, match_date)
);
create index if not exists team_corner_history_date_idx on team_corner_history (match_date);

create table if not exists extra_odds_snapshots (
  id bigint generated always as identity primary key,
  match_id text not null references baseline_scans(match_id) on delete cascade,
  stage text not null check (stage in ('T3H','T2H')),
  captured_at timestamptz not null default now(),
  kind text not null check (kind in ('CORNER','CARD')),
  market text not null check (market in ('AH','OU')),
  line numeric not null,
  price_a numeric not null check (price_a > 1),
  price_b numeric not null check (price_b > 1),
  bookmaker text not null default 'SBOBET',
  unique (match_id, stage, kind, market, line, bookmaker)
);

alter table team_corner_history enable row level security;
alter table extra_odds_snapshots enable row level security;
revoke all on team_corner_history, extra_odds_snapshots from anon, authenticated;
grant all on team_corner_history, extra_odds_snapshots to service_role;
