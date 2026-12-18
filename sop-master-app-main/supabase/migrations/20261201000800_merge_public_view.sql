/*
# Migration v2.5: GOP view cong khai (Zip2 UI + Zip gd2,3,4b)
- Them cot ty le 1X2 mo cua (nha / hoa / khach) va ten nha cai cung cap (uu tien Saba, thieu thi nha cai khac).
- Dung lai view v_public_matches day du: tran + tracking (GD2) + lockin (GD3) + audit (GD4) + ke mo cua + H2H.
- Xoa view cu roi tao lai, vi hai nhanh (view_odds_h2h va tracking_view) tung ghi de len nhau voi thu tu cot khac nhau.
- Chay lai khong loi.
*/
alter table baseline_scans add column if not exists odds_1x2_home_opening numeric;
alter table baseline_scans add column if not exists odds_1x2_draw_opening numeric;
alter table baseline_scans add column if not exists odds_1x2_away_opening numeric;
alter table baseline_scans add column if not exists odds_bookmaker_opening text;
alter table baseline_scans add column if not exists odds_opening_at timestamptz;
-- GD2: gia kem hien tai (cap nhat moi lan quet). 1X2 thap phan chau Au; chap, tai/xiu kieu Hong Kong.
alter table tracking_snapshots add column if not exists odds_1x2_home_current numeric;
alter table tracking_snapshots add column if not exists odds_1x2_draw_current numeric;
alter table tracking_snapshots add column if not exists odds_1x2_away_current numeric;
alter table tracking_snapshots add column if not exists odds_home_current numeric;
alter table tracking_snapshots add column if not exists odds_away_current numeric;
alter table tracking_snapshots add column if not exists odds_over_current numeric;
alter table tracking_snapshots add column if not exists odds_under_current numeric;

drop view if exists v_public_matches;
create view v_public_matches as
select b.match_id, b.match_order, b.kickoff_time_gmt7, b.league_code, b.league_name, b.match_title,
       b.home_team, b.away_team, b.home_logo, b.away_logo,
       b.poisson_home_win_prob, b.poisson_draw_prob, b.poisson_away_win_prob,
       b.xg_home_baseline, b.xg_away_baseline, b.data_status, b.xg_source,
       l.execution_status, l.official_lineup_check, l.risk_level_label, l.top3_predictions_summary,
       l.tier1_market_code, l.tier2_market_code,
       -- Doi hinh cong khai: bo truong role (suy ra tu thuat toan), chi giu id, ten, so ao, vi tri, o luoi.
       (select jsonb_agg(e - 'role') from jsonb_array_elements(l.home_lineup_starters) e) as home_lineup_starters,
       (select jsonb_agg(e - 'role') from jsonb_array_elements(l.away_lineup_starters) e) as away_lineup_starters,
       a.ft_score_actual, a.audit_verified,
       t.handicap_current, t.overunder_current, t.expected_edge_current, t.market_volume_trend,
       t.smart_money_signal, t.trap_odds_warning, t.data_status_tracking, t.tracking_updated_at,
       t.odds_cross_check_status,
       t.odds_1x2_home_current, t.odds_1x2_draw_current, t.odds_1x2_away_current, t.odds_home_current, t.odds_away_current, t.odds_over_current, t.odds_under_current,
       l.tier1_line_odds_stakes, l.tier2_line_odds_stakes, l.tier3_parlay_code_odds_stakes, l.tier4_special_code_stakes,
       -- KHONG dua ra view cong khai: LFI, RQI, truc doc, ghi chu chien thuat, nhan canh bao, ma canh bao (thuat toan noi bo).
       l.lock_timestamp,
       l.lockin_payload -> 'formation' as lockin_formation,
       -- KHONG dua ra view cong khai: bien thien xG, ma loi goc, CLV, RCII, hanh dong hieu chinh mo hinh (noi bo).
       a.xg_home_actual, a.xg_away_actual, a.tier1_result_pnl, a.tier2_result_pnl, a.tier3_result_pnl, a.tier4_result_pnl,
       a.net_pnl_coin,
       b.handicap_opening, b.odds_home_opening, b.odds_away_opening, b.overunder_opening, b.odds_over_opening, b.odds_under_opening, b.h2h_history,
       b.odds_1x2_home_opening, b.odds_1x2_draw_opening, b.odds_1x2_away_opening, b.odds_bookmaker_opening, b.odds_opening_at
from baseline_scans b
left join lockin_executions l on l.match_id = b.match_id and l.execution_status <> 'REVOKED'
left join closed_loop_audits a on a.match_id = b.match_id
left join tracking_snapshots t on t.match_id = b.match_id;

grant select on v_public_matches to anon, authenticated;
