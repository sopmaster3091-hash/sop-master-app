/*
# SOP Master 2026-2027 - Migration v2 (du an moi)

Dua tren cac quyet dinh da duyet trong tai lieu (muc 2 den 18):
- Ten cot tieng Anh snake_case (quy uoc B). Nhan tieng Viet xuat Excel/JSON nam o data/column_mapping.json.
- 4 bang giai doan: 31 + 15 + 27 + 30 = 103 cot (81 quy chuan + 19 phat sinh + closing_odds, clv_pct, lock_snapshot).
- Bang phu theo muc 15.6 va 16.3.
- AN TOAN: khach (anon) KHONG doc duoc bang goc. Chi doc cac VIEW v_public_*. Moi thao tac GHI dung service_role
  (chi dat o Cloudflare Worker, KHONG dat trong ma giao dien).
- Chay lai nhieu lan khong loi (IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE VIEW).
*/


-- ---------------------------------------------------------------------------
-- 0. Cau hinh giai va danh muc CLB
-- ---------------------------------------------------------------------------
create table if not exists league_config (
  league_code text primary key,                 -- EPL, LALIGA, SERIE_A, BUNDESLIGA, LIGUE_1, C1, C2, C3
  display_name text not null,
  source_code text,                             -- eng.1, esp.1, ita.1, ger.1, fra.1, uefa.champions, uefa.europa, uefa.europa.conf
  team_count int,
  direct_relegation int default 0,
  relegation_playoff int default 0,
  is_cup boolean default false,
  league_phase_teams int
);
insert into league_config (league_code, display_name, source_code, team_count, direct_relegation, relegation_playoff, is_cup, league_phase_teams) values
 ('EPL','Premier League','eng.1',20,3,0,false,null),
 ('LALIGA','La Liga','esp.1',20,3,0,false,null),
 ('SERIE_A','Serie A','ita.1',20,3,0,false,null),
 ('BUNDESLIGA','Bundesliga','ger.1',18,2,1,false,null),
 ('LIGUE_1','Ligue 1','fra.1',18,2,1,false,null),
 ('C1','UEFA Champions League','uefa.champions',36,0,0,true,36),
 ('C2','UEFA Europa League','uefa.europa',36,0,0,true,36),
 ('C3','UEFA Conference League','uefa.europa.conf',36,0,0,true,36)
on conflict (league_code) do nothing;

create table if not exists clubs (
  club_id text primary key,                     -- slug chuan, vd manchester-united
  club_name text not null,
  league_code text check (league_code in ('EPL','LALIGA','SERIE_A','BUNDESLIGA','LIGUE_1','UEFA')),  -- giai VDQG, hoac UEFA cho CLB ngoai Top 5
  competition_tags text[] default '{}',          -- {EPL,C1}
  head_coach text,
  coach_nationality text,
  coach_since date,
  formation_start text,                          -- [CHO CAP NHAT] hoac tu dong tu 5 doi hinh gan nhat (can >= 3 tran)
  formation_build text,
  style_note text,
  ppda_baseline numeric,
  data_status text default 'ACTIVE',
  updated_at timestamptz default now()
);
create table if not exists team_aliases (
  alias text primary key,
  club_id text not null references clubs(club_id) on delete cascade,
  source text
);
create table if not exists coach_changes (
  id bigint generated always as identity primary key,
  club_id text references clubs(club_id),
  old_coach text, new_coach text, effective_date date, source_url text,
  detected_at timestamptz default now()
);
create table if not exists pending_updates (
  id bigint generated always as identity primary key,
  club_id text references clubs(club_id),
  field text not null, old_value text, new_value text, source_url text,
  status text default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  created_at timestamptz default now(), decided_at timestamptz
);

-- ---------------------------------------------------------------------------
-- 1. Bon bang giai doan (103 cot)
-- ---------------------------------------------------------------------------
create table if not exists baseline_scans (  -- GD1 Baseline: 31 cot
  match_order int,
  kickoff_time_gmt7 timestamptz,
  league_name text,
  match_title text,
  match_id text primary key,
  handicap_opening numeric,
  odds_home_opening numeric,
  odds_away_opening numeric,
  overunder_opening numeric,
  odds_over_opening numeric,
  odds_under_opening numeric,
  xg_home_baseline numeric,
  xg_away_baseline numeric,
  poisson_home_win_prob numeric,
  poisson_draw_prob numeric,
  poisson_away_win_prob numeric,
  defensive_errors_stat jsonb,
  player_foul_card_props jsonb,
  setpiece_xg_xga_stat jsonb,
  weather_pitch_condition text,
  composite_card_risk_index numeric,
  data_status text,
  home_team text,
  away_team text,
  match_date date,
  league_code text,
  h2h_history jsonb,
  baseline_payload jsonb,
  home_logo text,
  away_logo text,
  xg_source text
);
create table if not exists tracking_snapshots (  -- GD2 Tracking: 15 cot
  match_order int,
  kickoff_time_gmt7 timestamptz,
  league_name text,
  match_title text,
  match_id text primary key references baseline_scans(match_id),
  handicap_current numeric,
  overunder_current numeric,
  expected_edge_current numeric,
  market_volume_trend text,
  smart_money_signal text,
  trap_odds_warning text,
  data_status_tracking text,
  tracking_updated_at timestamptz,
  odds_cross_check_status text,
  tracking_payload jsonb
);
create table if not exists lockin_executions (  -- GD3 Lock-in: 27 cot
  match_order int,
  kickoff_time_gmt7 timestamptz,
  league_name text,
  match_title text,
  match_id text primary key references baseline_scans(match_id),
  official_lineup_check boolean default false,
  core_axis_sanity text,
  lineup_depth_rqi numeric,
  home_lineup_starters jsonb,
  home_lineup_subs jsonb,
  away_lineup_starters jsonb,
  away_lineup_subs jsonb,
  tactical_synergy_note text,
  tier1_market_code text,
  tier1_line_odds_stakes jsonb,
  tier2_market_code text,
  tier2_line_odds_stakes jsonb,
  tier3_parlay_code_odds_stakes jsonb,
  tier4_special_code_stakes jsonb,
  top3_predictions_summary jsonb,
  risk_level_label text,
  lock_timestamp timestamptz,
  lfi_home_score numeric,
  lfi_away_score numeric,
  lockin_payload jsonb,
  execution_status text default 'PENDING' check (execution_status in ('PENDING','T1H_LINEUP_VERIFIED','FINAL_LOCKED','CIRCUIT_BREAKER_CANCELLED','REVOKED')),
  lock_snapshot jsonb
);
create table if not exists closed_loop_audits (  -- GD4 Audit: 30 cot
  match_order int,
  league_name text,
  match_title text,
  match_id text primary key references baseline_scans(match_id),
  ft_score_actual text,
  xg_home_actual numeric,
  xg_away_actual numeric,
  xg_variance numeric,
  inherited_home_starters jsonb,
  inherited_home_subs jsonb,
  inherited_away_starters jsonb,
  inherited_away_subs jsonb,
  audit_verified boolean default false,
  tier1_result_pnl numeric,
  tier2_result_pnl numeric,
  tier3_result_pnl numeric,
  tier4_result_pnl numeric,
  net_pnl_coin numeric,
  root_cause_category text check (root_cause_category in ('L-01','L-02','L-03','L-04')),
  mental_psychological_audit text,
  model_calibration_action text,
  defensive_errors_player_cards_actual jsonb,
  backtest_100matches_yield numeric,
  audit_timestamp timestamptz,
  rcii_index numeric,
  managerial_adaptation_bonus numeric,
  audit_payload jsonb,
  roi_match numeric,
  closing_odds jsonb,
  clv_pct numeric
);
alter table baseline_scans drop constraint if exists baseline_match_id_format;
alter table baseline_scans add constraint baseline_match_id_format
  check (match_id ~ '^[0-9]{8}_[A-Z0-9_]+_[a-z0-9-]+_[a-z0-9-]+$') not valid;

-- ---------------------------------------------------------------------------
-- 2. Bang phu
-- ---------------------------------------------------------------------------
create table if not exists odds_snapshots (
  id bigint generated always as identity primary key,
  match_id text not null references baseline_scans(match_id) on delete cascade,
  captured_at timestamptz not null default now(),
  stage text not null check (stage in ('OPENING','T3H','T2H','T1H','T30M','CLOSING')),
  bookmaker text, handicap numeric, odds_home numeric, odds_away numeric,
  overunder numeric, odds_over numeric, odds_under numeric, odds_1x2 jsonb, source text,
  unique (match_id, stage, bookmaker)
);
create table if not exists player_aliases (
  alias text primary key, player_id text not null, club_id text references clubs(club_id)
);
create table if not exists player_minutes_log (
  match_ref text not null,                      -- id tran theo nguon
  match_date date not null,
  club_id text not null references clubs(club_id),
  player_id text not null,
  player_name text not null,
  minutes_played int not null default 0,
  competition_kind text not null check (competition_kind in ('european_cup','domestic_league','national_cup','league_cup','intl_competitive','intl_friendly')),
  is_starter boolean default false,
  errors_leading_to_shot int, errors_leading_to_goal int, fouls int, yellow_cards int, red_cards int,
  source text not null,
  primary key (match_ref, player_id)
);
create index if not exists idx_minutes_club_date on player_minutes_log (club_id, match_date);
create index if not exists idx_minutes_player_date on player_minutes_log (player_id, match_date);
create table if not exists bankroll_daily (
  bankroll_date date primary key,               -- ngay van hanh GMT+7
  starting_coin numeric not null default 2000,
  pnl_settled numeric not null default 0,
  open_stakes numeric not null default 0,
  brake_level int not null default 0 check (brake_level between 0 and 4),
  weekly_brake text default 'none'
);
create table if not exists error_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz default now(),
  error_code text not null,                      -- E-01..E-17
  match_id text, stage text, details jsonb
);
create table if not exists parlay_tickets (
  ticket_id text primary key,                    -- vd 20261206_T3_001
  ticket_date date not null,
  tier int not null check (tier in (3,4)),
  legs int not null check (legs between 2 and 6),
  gross_odds numeric, total_edge numeric, stake_coin numeric,
  status text default 'PENDING' check (status in ('PENDING','LOCKED','CANCELLED','REVOKED','SETTLED')),
  locked_at timestamptz, deadline_at timestamptz, result_pnl numeric
);
create table if not exists parlay_legs (
  ticket_id text references parlay_tickets(ticket_id) on delete cascade,
  match_id text references baseline_scans(match_id),
  market_code text not null, odds numeric not null, p_final numeric not null, edge numeric not null,
  primary key (ticket_id, match_id)               -- khong ghep 2 keo cua cung 1 tran
);
create table if not exists prediction_outcomes (
  match_id text references baseline_scans(match_id),
  market text not null,                           -- 1X2, AH, OU, CORNERS, CARDS
  selection text not null,
  model_prob numeric not null, final_prob numeric, market_prob numeric,
  result text check (result in ('WIN','HALF_WIN','PUSH','HALF_LOSE','LOSE','VOID')),
  settled_at timestamptz,
  primary key (match_id, market, selection)
);
create table if not exists league_standings (
  league_code text references league_config(league_code), season text not null, team_id text references clubs(club_id),
  position int, played int, points int, goal_diff int, updated_at timestamptz default now(),
  primary key (league_code, season, team_id)
);
create table if not exists cup_league_phase (
  league_code text references league_config(league_code), season text not null, team_id text references clubs(club_id),
  position int, played int, points int, goal_diff int, updated_at timestamptz default now(),
  primary key (league_code, season, team_id)
);

-- ---------------------------------------------------------------------------
-- 3. Bao mat: RLS bat, khong policy cho anon tren bang goc; khach chi doc VIEW
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['league_config','clubs','team_aliases','coach_changes','pending_updates',
    'baseline_scans','tracking_snapshots','lockin_executions','closed_loop_audits','odds_snapshots',
    'player_aliases','player_minutes_log','bankroll_daily','error_events','parlay_tickets','parlay_legs',
    'prediction_outcomes','league_standings','cup_league_phase']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;

-- Cac view duoi day la thu DUY NHAT khach doc duoc. Khong co cot *_payload, lock_snapshot, nguon thong tin noi bo.
drop view if exists v_public_matches;
create or replace view v_public_matches as
select b.match_id, b.match_order, b.kickoff_time_gmt7, b.league_code, b.league_name, b.match_title,
       b.home_team, b.away_team, b.home_logo, b.away_logo,
       b.poisson_home_win_prob, b.poisson_draw_prob, b.poisson_away_win_prob,
       b.xg_home_baseline, b.xg_away_baseline, b.data_status, b.xg_source,
       l.execution_status, l.official_lineup_check, l.risk_level_label, l.top3_predictions_summary,
       l.tier1_market_code, l.tier2_market_code, l.home_lineup_starters, l.away_lineup_starters,
       a.ft_score_actual, a.audit_verified
from baseline_scans b
left join lockin_executions l on l.match_id = b.match_id and l.execution_status <> 'REVOKED'
left join closed_loop_audits a on a.match_id = b.match_id;

create or replace view v_public_clubs as
select club_id, club_name, league_code, competition_tags, head_coach, coach_nationality, coach_since,
       formation_start, formation_build, style_note
from clubs;

grant select on v_public_matches, v_public_clubs to anon, authenticated;
-- Luu y: view chay voi quyen chu so huu nen anon doc duoc view du bang goc khoa. Dung security_invoker = false (mac dinh).
