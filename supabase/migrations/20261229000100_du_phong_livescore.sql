-- Du lieu du phong tu LiveScore. Luu RIENG, khong ghi de bang chinh. Chay lai khong loi.
create table if not exists backup_xg (
  team text not null, match_date date not null, opponent text not null,
  xg numeric not null, xga numeric not null, fetched_at timestamptz not null default now(),
  primary key (team, match_date)
);
create table if not exists backup_coach (
  club_id text primary key, coach_name text, ls_team_id text, ls_name text, fetched_at timestamptz
);
alter table backup_xg enable row level security;
alter table backup_coach enable row level security;
grant all on backup_xg to service_role;
grant all on backup_coach to service_role;
-- Ban thang de dung khi khong nguon nao du xG cho ca tran.
alter table backup_xg add column if not exists gf integer, add column if not exists ga integer;
alter table backup_xg alter column xg drop not null, alter column xga drop not null;
