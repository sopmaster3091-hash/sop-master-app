-- Migration GD4a: Live Standings Trigger (Cong thuc 6). league_standings va cup_league_phase da co o v2_schema.
-- Moi dong = mot tran SAP da (chua FINAL_LOCKED) cung ngay voi ket qua vua co; GD3 doc he so dong luc tu day.
create table if not exists live_standings_triggers (
  match_id text primary key,
  league_code text not null,
  season text not null,
  motivation_home numeric not null default 1,
  motivation_away numeric not null default 1,
  reason jsonb,
  computed_at timestamptz default now()
);
alter table live_standings_triggers enable row level security;
revoke all on live_standings_triggers from anon, authenticated;
grant all on live_standings_triggers to service_role;

-- Tran den hiep phu / luan luu: goals_home/away giu ti so 90 phut (tat toan keo); ti so cuoi chi de biet doi di tiep.
alter table fixtures_cache add column if not exists decided_in text check (decided_in in ('AET','PEN'));
alter table fixtures_cache add column if not exists et_goals_home int;
alter table fixtures_cache add column if not exists et_goals_away int;

-- Cup loai truc tiep: luan luu + CLB di tiep (tong hai luot / hiep phu / luan luu)
alter table fixtures_cache add column if not exists pen_goals_home int;
alter table fixtures_cache add column if not exists pen_goals_away int;
alter table fixtures_cache add column if not exists advanced_club_id text;
