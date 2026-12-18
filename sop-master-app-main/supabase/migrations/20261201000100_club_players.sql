/*
# Migration v2.1: danh sach cau thu cua 166 CLB
Chay SAU 20261201000000_v2_schema.sql.
*/
create table if not exists club_players (
  player_key text primary key,                     -- club_id:slug-ten
  club_id text not null references clubs(club_id) on delete cascade,
  player_name text not null,
  position_group text not null check (position_group in ('GK','DF','MF','FW')),   -- TM, HV, TV, TD trong PDF
  is_active boolean not null default true,
  source text default 'PDF Nhan su CLB 2026-2027',
  updated_at timestamptz default now()
);
create index if not exists idx_club_players_club on club_players (club_id);
alter table club_players enable row level security;
revoke all on club_players from anon, authenticated;
create or replace view v_public_club_players as
  select club_id, player_name, position_group from club_players where is_active;
grant select on v_public_club_players to anon, authenticated;
