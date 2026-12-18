/*
# Migration v2.3: GD2 Tracking hien len giao dien
Chay SAU cac file truoc. Chay lai khong loi. Chi THEM cot vao cuoi view v_public_matches
(khong lo tracking_payload). Cot moi: handicap_current, overunder_current, expected_edge_current,
market_volume_trend, smart_money_signal, trap_odds_warning, data_status_tracking, tracking_updated_at, odds_cross_check_status.
*/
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
       t.odds_cross_check_status
from baseline_scans b
left join lockin_executions l on l.match_id = b.match_id and l.execution_status <> 'REVOKED'
left join closed_loop_audits a on a.match_id = b.match_id
left join tracking_snapshots t on t.match_id = b.match_id;

grant select on v_public_matches to anon, authenticated;
