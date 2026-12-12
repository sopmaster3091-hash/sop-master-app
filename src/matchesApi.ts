// Doc VIEW cong khai v_public_matches tu Supabase (chi doc, khong bao gio ghi).
import { isYyyymmdd, todayGmt7, todayUtc } from "./time.ts";
import { supabaseAuthHeaders } from "./keys.ts";

export interface Env {
  SUPABASE_URL: string;       // vd https://abcd.supabase.co
  SUPABASE_ANON_KEY: string;  // khoa anon/publishable: chi doc duoc cac view v_public_*
  ASSETS: { fetch: (r: Request) => Promise<Response> };
}

const COLUMNS = [
  "match_id", "match_order", "kickoff_time_gmt7", "league_code", "league_name", "match_title",
  "home_team", "away_team", "home_logo", "away_logo",
  "poisson_home_win_prob", "poisson_draw_prob", "poisson_away_win_prob",
  "xg_home_baseline", "xg_away_baseline", "data_status", "xg_source",
  "execution_status", "official_lineup_check", "risk_level_label", "top3_predictions_summary",
  "tier1_market_code", "tier2_market_code", "ft_score_actual", "audit_verified",
  "handicap_opening", "odds_home_opening", "odds_away_opening", "overunder_opening", "odds_over_opening", "odds_under_opening", "h2h_history",
  "odds_1x2_home_opening", "odds_1x2_draw_opening", "odds_1x2_away_opening", "odds_bookmaker_opening", "odds_opening_at",
  "handicap_current", "overunder_current", "expected_edge_current", "market_volume_trend", "smart_money_signal",
  "trap_odds_warning", "data_status_tracking", "tracking_updated_at", "odds_cross_check_status",
  "odds_1x2_home_current", "odds_1x2_draw_current", "odds_1x2_away_current", "odds_home_current", "odds_away_current", "odds_over_current", "odds_under_current",
  "tier1_line_odds_stakes", "tier2_line_odds_stakes", "tier3_parlay_code_odds_stakes", "tier4_special_code_stakes",
  "core_axis_sanity", "lineup_depth_rqi", "lfi_home_score", "lfi_away_score", "tactical_synergy_note", "lock_timestamp",
  "xg_home_actual", "xg_away_actual", "xg_variance", "tier1_result_pnl", "tier2_result_pnl", "tier3_result_pnl", "tier4_result_pnl",
  "net_pnl_coin", "root_cause_category", "clv_pct", "rcii_index", "model_calibration_action",
].join(",");

const PARLAY_COLUMNS = "ticket_id,ticket_date,tier,legs,gross_odds,total_edge,stake_coin,status,locked_at,deadline_at,result_pnl,legs_detail";

export function buildParlaysUrl(supabaseUrl: string, date: string): string {
  if (!isYyyymmdd(date)) throw new Error("date phai la YYYYMMDD");
  const q = new URLSearchParams({ select: PARLAY_COLUMNS, ticket_date: `eq.${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, order: "ticket_id.asc", limit: "100" });
  return `${supabaseUrl.replace(/\/$/, "")}/rest/v1/v_public_parlays?${q.toString()}`;
}

export function buildMatchesUrl(supabaseUrl: string, date: string): string {
  if (!isYyyymmdd(date)) throw new Error("date phai la YYYYMMDD");
  const q = new URLSearchParams({
    select: COLUMNS,
    match_id: `like.${date}_*`,
    order: "kickoff_time_gmt7.asc",
    limit: "200",
  });
  return `${supabaseUrl.replace(/\/$/, "")}/rest/v1/v_public_matches?${q.toString()}`;
}

/** Ngay theo gio Viet Nam (GMT+7): tran co gio da tu 00:00 den 23:59 GMT+7. Match_ID van theo ngay UTC, chi viec HIEN THI theo GMT+7. */
export function buildMatchesByDayUrl(supabaseUrl: string, dayGmt7: string): string {
  if (!isYyyymmdd(dayGmt7)) throw new Error("day phai la YYYYMMDD");
  const startMs = Date.UTC(Number(dayGmt7.slice(0, 4)), Number(dayGmt7.slice(4, 6)) - 1, Number(dayGmt7.slice(6, 8))) - 7 * 3600 * 1000;
  const q = new URLSearchParams({ select: COLUMNS, order: "kickoff_time_gmt7.asc", limit: "200" });
  q.append("kickoff_time_gmt7", `gte.${new Date(startMs).toISOString()}`);
  q.append("kickoff_time_gmt7", `lt.${new Date(startMs + 24 * 3600 * 1000).toISOString()}`);
  return `${supabaseUrl.replace(/\/$/, "")}/rest/v1/v_public_matches?${q.toString()}`;
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30" };

export async function handleApi(req: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "chi ho tro GET" }), { status: 405, headers: JSON_HEADERS });

  if (url.pathname === "/api/health") {
    return new Response(JSON.stringify({ ok: true, today_utc: todayUtc(), has_supabase: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY) }), { headers: JSON_HEADERS });
  }

  if (url.pathname === "/api/matches") {
    // ?day=YYYYMMDD: ngay theo gio Viet Nam (GMT+7), mac dinh la hom nay. ?date=YYYYMMDD: ngay bong da UTC (theo Match_ID), giu de tuong thich.
    const byDate = url.searchParams.get("date");
    const day = url.searchParams.get("day") ?? (byDate === null ? todayGmt7() : null);
    const key = byDate ?? day ?? "";
    if (!isYyyymmdd(key)) return new Response(JSON.stringify({ error: "date/day phai la YYYYMMDD" }), { status: 400, headers: JSON_HEADERS });
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY)
      return new Response(JSON.stringify({ error: "chua cau hinh SUPABASE_URL / SUPABASE_ANON_KEY" }), { status: 500, headers: JSON_HEADERS });
    const target = day !== null && byDate === null ? buildMatchesByDayUrl(env.SUPABASE_URL, key) : buildMatchesUrl(env.SUPABASE_URL, key);
    const r = await fetchImpl(target, { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });
    if (!r.ok) return new Response(JSON.stringify({ error: "supabase tra loi loi", status: r.status }), { status: 502, headers: JSON_HEADERS });
    const rows = await r.json();
    return new Response(JSON.stringify({ date: key, count: Array.isArray(rows) ? rows.length : 0, matches: rows }), { headers: JSON_HEADERS });
  }

  if (url.pathname === "/api/parlays") {
    const date = url.searchParams.get("date") ?? todayUtc();
    if (!isYyyymmdd(date)) return new Response(JSON.stringify({ error: "date phai la YYYYMMDD" }), { status: 400, headers: JSON_HEADERS });
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY)
      return new Response(JSON.stringify({ error: "chua cau hinh SUPABASE_URL / SUPABASE_ANON_KEY" }), { status: 500, headers: JSON_HEADERS });
    const r = await fetchImpl(buildParlaysUrl(env.SUPABASE_URL, date), { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });
    if (!r.ok) return new Response(JSON.stringify({ error: "supabase tra loi loi", status: r.status }), { status: 502, headers: JSON_HEADERS });
    const rows = await r.json();
    return new Response(JSON.stringify({ date, count: Array.isArray(rows) ? rows.length : 0, tickets: rows }), { headers: JSON_HEADERS });
  }

  return new Response(JSON.stringify({ error: "khong co duong dan nay" }), { status: 404, headers: JSON_HEADERS });
}
