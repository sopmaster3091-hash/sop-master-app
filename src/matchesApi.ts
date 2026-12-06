// Doc VIEW cong khai v_public_matches tu Supabase (chi doc, khong bao gio ghi).
import { isYyyymmdd, todayGmt7 } from "./time.ts";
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
].join(",");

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

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30" };

export async function handleApi(req: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "chi ho tro GET" }), { status: 405, headers: JSON_HEADERS });

  if (url.pathname === "/api/health") {
    return new Response(JSON.stringify({ ok: true, today_gmt7: todayGmt7(), has_supabase: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY) }), { headers: JSON_HEADERS });
  }

  if (url.pathname === "/api/matches") {
    const date = url.searchParams.get("date") ?? todayGmt7();
    if (!isYyyymmdd(date)) return new Response(JSON.stringify({ error: "date phai la YYYYMMDD" }), { status: 400, headers: JSON_HEADERS });
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY)
      return new Response(JSON.stringify({ error: "chua cau hinh SUPABASE_URL / SUPABASE_ANON_KEY" }), { status: 500, headers: JSON_HEADERS });
    const r = await fetchImpl(buildMatchesUrl(env.SUPABASE_URL, date), {
      headers: supabaseAuthHeaders(env.SUPABASE_ANON_KEY),
    });
    if (!r.ok) return new Response(JSON.stringify({ error: "supabase tra loi loi", status: r.status }), { status: 502, headers: JSON_HEADERS });
    const rows = await r.json();
    return new Response(JSON.stringify({ date, count: Array.isArray(rows) ? rows.length : 0, matches: rows }), { headers: JSON_HEADERS });
  }

  return new Response(JSON.stringify({ error: "khong co duong dan nay" }), { status: 404, headers: JSON_HEADERS });
}
