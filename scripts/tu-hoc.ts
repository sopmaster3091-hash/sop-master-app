// Tu hoc hang ngay: cham keo goc/the vao prediction_outcomes, do lai cac cong thuc goc, luu learning_runs.
// Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY.
import { scoreFormulas, scoreMarkets, sideOutcomes, learningText, type Audited, type HistRow } from "../extra/learning.ts";
import { supabaseAuthHeaders } from "../src/keys.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const base = `${e.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`, auth = supabaseAuthHeaders(e.SUPABASE_SERVICE_KEY);

async function readAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${base}/${path}&limit=1000&offset=${offset}`, { headers: auth });
    if (!r.ok) throw new Error(`doc ${path.split("?")[0]}: ${r.status} ${await r.text()}`);
    const page = (await r.json()) as T[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
async function upsert(table: string, conflict: string, rows: unknown[]) {
  if (!rows.length) return;
  const r = await fetch(`${base}/${table}?on_conflict=${conflict}`, { method: "POST", headers: { ...auth, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
  if (!r.ok) throw new Error(`ghi ${table}: ${r.status} ${await r.text()}`);
}

type TS = { corners?: number; yellow?: number; second_yellow?: number; red?: number };
const clubs = await readAll<{ club_id: string; club_name: string; league_code: string }>("clubs?select=club_id,club_name,league_code&order=club_id");
const idOf = new Map(clubs.map((c) => [c.club_name, c.club_id]));
const history = await readAll<HistRow>("team_corner_history?select=team,match_date,opponent,corners_for,corners_against,goals_for,goals_against,is_home&order=team,match_date");
const audits = await readAll<{ match_id: string; audit_payload: { g4a?: { corners?: { home: number | null; away: number | null }; team_stats?: { home?: TS; away?: TS }; cards?: unknown[]; minutes?: unknown[] } } | null }>("closed_loop_audits?select=match_id,audit_payload&order=match_id");
const base_ = await readAll<{ match_id: string; match_date: string; home_team: string; away_team: string }>("baseline_scans?select=match_id,match_date,home_team,away_team&order=match_id");
const sides = await readAll<{ match_id: string } & Audited["side"]>("match_side_markets?select=*&order=match_id");
const cardRows = await readAll<{ hy: number | null; ay: number | null; hr: number | null; ar: number | null }>("match_card_history?select=hy,ay,hr,ar&order=fotmob_match_id");

const info = new Map(base_.map((b) => [b.match_id, b])), side = new Map(sides.map((s) => [s.match_id, s]));
const audited: Audited[] = audits.flatMap((a) => {
  const b = info.get(a.match_id), g = a.audit_payload?.g4a;
  if (!b || !g) return [];
  const t = g.team_stats, c = g.corners;
  const count = (x?: TS) => (x?.yellow ?? 0) + (x?.second_yellow ?? 0) + (x?.red ?? 0);
  const cards = t?.home && t?.away ? count(t.home) + count(t.away) : g.cards?.length || g.minutes?.length ? (g.cards?.length ?? 0) : null;
  return [{ match_id: a.match_id, match_date: String(b.match_date).slice(0, 10), home_id: idOf.get(b.home_team) ?? "", away_id: idOf.get(b.away_team) ?? "",
    corners: c && c.home !== null && c.away !== null ? { home: Number(c.home), away: Number(c.away) } : null, cards, side: side.get(a.match_id) ?? {} }];
});
const totals = cardRows.filter((r) => r.hy !== null && r.ay !== null).map((r) => Number(r.hy) + Number(r.ay) + Number(r.hr ?? 0) + Number(r.ar ?? 0));
const settled = sideOutcomes(audited, history, totals.length ? totals.reduce((s, x) => s + x, 0) / totals.length : null);
await upsert("prediction_outcomes", "match_id,market,selection", settled.rows.map((r) => ({ ...r, settled_at: new Date().toISOString() })));

const outcomes = await readAll<{ market: string; model_prob: number; market_prob: number | null; result: string | null }>("prediction_outcomes?select=market,model_prob,market_prob,result&order=match_id,market,selection");
const report = {
  run_date: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10),
  formulas: scoreFormulas(history, new Map(clubs.map((c) => [c.club_id, c.league_code]))),
  markets: scoreMarkets(outcomes),
  data: { tran_kiem_toan: audits.length, co_goc_the: audited.length, lich_su_goc: history.length, lich_su_the: cardRows.length, keo_goc_the_da_cham: settled.rows.length, thieu_lich_su: settled.skipped },
};
await upsert("learning_runs", "run_date", [report]);
console.log(learningText(report));
