/*
# Migration v2.4: GD3 + GD4b
Chay SAU cac file truoc. Chay lai khong loi.
- player_minutes_log them 3 cot: rating (diem danh gia), pos (vi tri G/D/M/F), role (GK/CB/FB/CM/W/ST suy ra tu so do).
- v_public_matches them cot GD3 / GD4b cho giao dien (them o cuoi, khong doi cot cu).
*/
alter table player_minutes_log add column if not exists rating numeric;
alter table player_minutes_log add column if not exists pos text;
alter table player_minutes_log add column if not exists role text;
create index if not exists idx_pml_club_date on player_minutes_log (club_id, match_date);

drop view if exists v_public_matches;
create or replace view v_public_matches as
select b.match_id, b.match_order, b.kickoff_time_gmt7, b.league_code, b.league_name, b.match_title,
       b.home_team, b.away_team, b.home_logo, b.away_logo,
       b.poisson_home_win_prob, b.poisson_draw_prob, b.poisson_away_win_prob,
       b.xg_home_baseline, b.xg_away_baseline, b.data_status, b.xg_source,
       l.execution_status, l.official_lineup_check, l.risk_level_label, l.top3_predictions_summary,
       l.tier1_market_code, l.tier2_market_code, l.home_lineup_starters, l.away_lineup_starters,
       a.ft_score_actual, a.audit_verified,
       t.handicap_current, t.overunder_current, t.expected_edge_current, t.market_volume_trend,
       t.smart_money_signal, t.trap_odds_warning, t.data_status_tracking, t.tracking_updated_at,
       t.odds_cross_check_status,
       l.tier1_line_odds_stakes, l.tier2_line_odds_stakes, l.tier3_parlay_code_odds_stakes, l.tier4_special_code_stakes,
       l.core_axis_sanity, l.lineup_depth_rqi, l.lfi_home_score, l.lfi_away_score, l.tactical_synergy_note, l.lock_timestamp,
       a.xg_home_actual, a.xg_away_actual, a.xg_variance, a.tier1_result_pnl, a.tier2_result_pnl, a.tier3_result_pnl, a.tier4_result_pnl,
       a.net_pnl_coin, a.root_cause_category, a.clv_pct, a.rcii_index, a.model_calibration_action
from baseline_scans b
left join lockin_executions l on l.match_id = b.match_id and l.execution_status <> 'REVOKED'
left join closed_loop_audits a on a.match_id = b.match_id
left join tracking_snapshots t on t.match_id = b.match_id;

grant select on v_public_matches to anon, authenticated;

-- Bang xien Tang 3 / Tang 4 (cac tran khac khung gio nen tach rieng khoi bang tran)
create or replace view v_public_parlays as
select t.ticket_id, t.ticket_date, t.tier, t.legs, t.gross_odds, t.total_edge, t.stake_coin, t.status, t.locked_at, t.deadline_at, t.result_pnl,
       (select jsonb_agg(jsonb_build_object('match_id', l.match_id, 'match_title', b.match_title, 'kickoff_time_gmt7', b.kickoff_time_gmt7,
                                            'market_code', l.market_code, 'odds', l.odds, 'p_final', l.p_final, 'edge', l.edge) order by b.kickoff_time_gmt7)
        from parlay_legs l join baseline_scans b on b.match_id = l.match_id where l.ticket_id = t.ticket_id) as legs_detail
from parlay_tickets t;

grant select on v_public_parlays to anon, authenticated;
