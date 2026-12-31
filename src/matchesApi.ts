// Doc VIEW cong khai v_public_matches tu Supabase (chi doc, khong bao gio ghi).
import { currentWeekWindow } from "./weeklyReport.ts";
import { actualsOf, parseCandidateCode, settlePick } from "./pipeline/settlement.ts";
import { isYyyymmdd, todayUtc, windowDayUtc } from "./time.ts";
import { supabaseAuthHeaders } from "./keys.ts";

export interface Env {
  SUPABASE_SERVICE_KEY?: string;
  SUPABASE_URL: string;       // vd https://abcd.supabase.co
  SUPABASE_ANON_KEY: string;  // khoa anon/publishable: chi doc duoc cac view v_public_*
  ASSETS: { fetch: (r: Request) => Promise<Response> };
}

const BASE_COLUMNS = [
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
  "lock_timestamp", "lockin_formation", "home_lineup_starters", "away_lineup_starters",
  "xg_home_actual", "xg_away_actual", "tier1_result_pnl", "tier2_result_pnl", "tier3_result_pnl", "tier4_result_pnl",
  "net_pnl_coin",
];

// Keo phu, phong do, bien dong: cot cua bang match_side_markets (migration 20261201002000). Chua chay migration thi API tu bo nhom cot nay, khong loi.
const SIDE_COLUMNS = [
  "corner_handicap_line", "corner_odds_home", "corner_odds_away", "corner_ou_line", "corner_odds_over", "corner_odds_under",
  "card_ou_line", "card_odds_over", "card_odds_under", "card_handicap_line", "card_odds_home", "card_odds_away",
  "form_home", "form_away", "form_home_gf", "form_home_ga", "form_away_gf", "form_away_ga", "odds_movement",
];
// Phat goc / the phat that sau tran (migration 20261220000200): thieu thi API tu bo nhom cot nay, khong loi.
const G4A_COLUMNS = ["corners_actual", "cards_actual", "g4a_players", "tier4_score_code_odds_stakes", "tier4_score_result_pnl"];   // 2 cot cuoi: ky so Tang 4 (migration 20261227000200)
const COLUMNS = [...BASE_COLUMNS, ...SIDE_COLUMNS, ...G4A_COLUMNS].join(",");
const COLUMNS_NO_G4A = [...BASE_COLUMNS, ...SIDE_COLUMNS].join(",");
const COLUMNS_BASE_ONLY = BASE_COLUMNS.join(",");

export const COLUMNS_FOR_TEST = COLUMNS;

const PARLAY_COLUMNS = "ticket_id,ticket_date,tier,legs,gross_odds,total_edge,stake_coin,status,locked_at,deadline_at,result_pnl,legs_detail";

export function buildParlaysUrl(supabaseUrl: string, date: string): string {
  if (!isYyyymmdd(date)) throw new Error("date phai la YYYYMMDD");
  const q = new URLSearchParams({ select: PARLAY_COLUMNS, ticket_date: `eq.${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, order: "ticket_id.asc", limit: "100" });
  return `${supabaseUrl.replace(/\/$/, "")}/rest/v1/v_public_parlays?${q.toString()}`;
}

/** Tong lai/lo tuan dang chay (07:00 thu Sau den 07:00 thu Sau, GMT+7, cung moc voi mail) tu cac tran da kiem toan. */
export function buildWeekUrl(supabaseUrl: string, fromUtc: string, toUtc: string, withScore = true): string {
  const q = new URLSearchParams({ select: ["match_id", "net_pnl_coin", ...(withScore ? ["tier4_score_result_pnl"] : [])].join(","), limit: "1000" });
  q.append("kickoff_time_gmt7", `gte.${fromUtc}`); q.append("kickoff_time_gmt7", `lt.${toUtc}`); q.append("ft_score_actual", "not.is.null");
  return `${supabaseUrl.replace(/\/$/, "")}/rest/v1/v_public_matches?${q.toString()}`;
}

export function buildMatchesUrl(supabaseUrl: string, date: string, withSide = true, withG4a = withSide): string {
  if (!isYyyymmdd(date)) throw new Error("date phai la YYYYMMDD");
  const q = new URLSearchParams({
    select: withSide ? (withG4a ? COLUMNS : COLUMNS_NO_G4A) : COLUMNS_BASE_ONLY,
    match_id: `like.${date}_*`,
    order: "kickoff_time_gmt7.asc",
    limit: "200",
  });
  return `${supabaseUrl.replace(/\/$/, "")}/rest/v1/v_public_matches?${q.toString()}`;
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30" };

type Leg = { match_id: string; market_code: string; ft?: string | null; result?: string | null };
/** Gan ty so va thang/thua cho tung chan xien, cung cach tat toan voi GD4b. Doc loi thi giu nguyen phieu (chan hien "cho ket qua"). */
async function withLegResults(tickets: { legs_detail?: Leg[] | null }[], env: Env, fetchImpl: typeof fetch): Promise<void> {
  const legs = tickets.flatMap((t) => t.legs_detail ?? []), key = env.SUPABASE_SERVICE_KEY;
  if (!legs.length || !env.SUPABASE_URL || !key) return;
  try {
    const q = new URLSearchParams({ select: "match_id,ft_score_actual,audit_payload", match_id: `in.(${[...new Set(legs.map((l) => l.match_id))].join(",")})` });
    const r = await fetchImpl(`${env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/closed_loop_audits?${q}`, { headers: supabaseAuthHeaders(key) });
    if (!r.ok) return;
    const audits = new Map(((await r.json()) as { match_id: string; ft_score_actual: string | null; audit_payload: unknown }[]).map((a) => [a.match_id, a]));
    for (const l of legs) {
      const a = audits.get(l.match_id), sc = /^(\d+)-(\d+)$/.exec(String(a?.ft_score_actual ?? "")), c = parseCandidateCode(l.market_code);
      l.ft = sc ? sc[0] : null;
      l.result = sc && c ? settlePick(c.market, c.selection, c.line, Number(sc[1]), Number(sc[2]), actualsOf(a!.audit_payload)) : null;
    }
  } catch { /* khong co ket qua chan thi thoi */ }
}

export async function handleApi(req: Request, env: Env, fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "chi ho tro GET" }), { status: 405, headers: JSON_HEADERS });

  if (url.pathname === "/api/health") {
    return new Response(JSON.stringify({ ok: true, today_utc: todayUtc(), has_supabase: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY) }), { headers: JSON_HEADERS });
  }

  if (url.pathname === "/api/matches") {
    // ?date=YYYYMMDD: ngay bong da UTC (theo Match_ID). Mac dinh la ngay cua cua so van hanh hien tai (16:30 den 04:00 gio Viet Nam).
    const date = url.searchParams.get("date") ?? windowDayUtc();
    if (!isYyyymmdd(date)) return new Response(JSON.stringify({ error: "date phai la YYYYMMDD" }), { status: 400, headers: JSON_HEADERS });
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY)
      return new Response(JSON.stringify({ error: "chua cau hinh SUPABASE_URL / SUPABASE_ANON_KEY" }), { status: 500, headers: JSON_HEADERS });
    let r = await fetchImpl(buildMatchesUrl(env.SUPABASE_URL, date), { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });
    // 400 = view chua co cot moi (chua chay migration): bo dan tung nhom cot (goc/the that, roi keo phu) de trang van chay.
    if (r.status === 400) r = await fetchImpl(buildMatchesUrl(env.SUPABASE_URL, date, true, false), { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });
    if (r.status === 400) r = await fetchImpl(buildMatchesUrl(env.SUPABASE_URL, date, false), { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });
    if (!r.ok) return new Response(JSON.stringify({ error: "supabase tra loi loi", status: r.status }), { status: 502, headers: JSON_HEADERS });
    const rows = await r.json();
    return new Response(JSON.stringify({ date, count: Array.isArray(rows) ? rows.length : 0, matches: rows }), { headers: JSON_HEADERS });
  }

  if (url.pathname === "/api/parlays") {
    const date = url.searchParams.get("date") ?? todayUtc();
    if (!isYyyymmdd(date)) return new Response(JSON.stringify({ error: "date phai la YYYYMMDD" }), { status: 400, headers: JSON_HEADERS });
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY)
      return new Response(JSON.stringify({ error: "chua cau hinh SUPABASE_URL / SUPABASE_ANON_KEY" }), { status: 500, headers: JSON_HEADERS });
    const r = await fetchImpl(buildParlaysUrl(env.SUPABASE_URL, date), { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });
    if (!r.ok) return new Response(JSON.stringify({ error: "supabase tra loi loi", status: r.status }), { status: 502, headers: JSON_HEADERS });
    const rows = await r.json();
    if (Array.isArray(rows)) await withLegResults(rows, env, fetchImpl);
    return new Response(JSON.stringify({ date, count: Array.isArray(rows) ? rows.length : 0, tickets: rows }), { headers: JSON_HEADERS });
  }

  if (url.pathname === "/api/week") {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY)
      return new Response(JSON.stringify({ error: "chua cau hinh SUPABASE_URL / SUPABASE_ANON_KEY" }), { status: 500, headers: JSON_HEADERS });
    const w = currentWeekWindow(new Date());
    let r = await fetchImpl(buildWeekUrl(env.SUPABASE_URL, w.fromUtc, w.toUtc), { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });
    if (r.status === 400) r = await fetchImpl(buildWeekUrl(env.SUPABASE_URL, w.fromUtc, w.toUtc, false), { headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY) });   // view chua co cot ky so
    if (!r.ok) return new Response(JSON.stringify({ error: "supabase tra loi loi", status: r.status }), { status: 502, headers: JSON_HEADERS });
    const rows = (await r.json()) as { net_pnl_coin?: unknown; tier4_score_result_pnl?: unknown }[];
    const n = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? 0 : Number(v));
    const net = Math.round(rows.reduce((s, x) => s + n(x.net_pnl_coin), 0) * 100) / 100;
    const scoreNet = Math.round(rows.reduce((s, x) => s + n(x.tier4_score_result_pnl), 0) * 100) / 100;
    return new Response(JSON.stringify({ from: w.fromUtc, to: w.toUtc, label: w.label, matches: Array.isArray(rows) ? rows.length : 0, net, score_net: scoreNet }), { headers: JSON_HEADERS });
  }

  return new Response(JSON.stringify({ error: "khong co duong dan nay" }), { status: 404, headers: JSON_HEADERS });
}
