// Tu hoc tu du lieu da luu: cham keo goc/the sau tran va do cac cong thuc goc. Thuan tinh toan.
// KHONG tu doi mo hinh: ket qua luu vao learning_runs va gui kem mail tuan de chu duyet.
import { settleBet } from "../engine/settle.ts";
import { xgWeighted, XG_MAX_GAMES } from "../engine/xg.ts";
import { countMatrix, tiltCornersByGoals } from "./cornersCards.ts";

export interface HistRow { team: string; match_date: string; opponent: string; corners_for: number; corners_against: number; goals_for: number | null; goals_against: number | null; is_home: boolean | null }
export interface Audited { match_id: string; match_date: string; home_id: string; away_id: string; corners: { home: number; away: number } | null; cards: number | null;
  side: { corner_handicap_line?: unknown; corner_odds_home?: unknown; corner_odds_away?: unknown; corner_ou_line?: unknown; corner_odds_over?: unknown; corner_odds_under?: unknown; card_ou_line?: unknown; card_odds_over?: unknown; card_odds_under?: unknown } }
export interface SideOutcome { match_id: string; market: "CORNER_AH" | "CORNER_OU" | "CARD_OU"; selection: string; model_prob: number; final_prob: number; market_prob: number; result: string }

type Mu = { home: number; away: number };
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

function index(history: HistRow[]) {
  const by = new Map<string, HistRow[]>();
  for (const r of history) { const a = by.get(r.team) ?? []; a.push(r); by.set(r.team, a); }
  for (const a of by.values()) a.sort((x, y) => y.match_date.localeCompare(x.match_date));
  return (team: string, before: string, n: number, venue?: boolean) => (by.get(team) ?? []).filter((r) => r.match_date < before && (venue === undefined || r.is_home === venue)).slice(0, n);
}

export const CORNER_FORMULAS = ["dang_dung", "loi_the_san", "theo_san", "tron_50_50", "20_tran_loi_the"] as const;
export type CornerFormula = (typeof CORNER_FORMULAS)[number];

/** Ky vong goc theo tung cong thuc, chi dung tran TRUOC ngay `before`. null = thieu du lieu (< 5 tran). */
function cornerModels(get: ReturnType<typeof index>, home: string, away: string, before: string, homeEdge: number): Record<CornerFormula, Mu> | null {
  const h = get(home, before, XG_MAX_GAMES), a = get(away, before, XG_MAX_GAMES), hv = get(home, before, XG_MAX_GAMES, true), av = get(away, before, XG_MAX_GAMES, false);
  if (Math.min(h.length, a.length, hv.length, av.length) < 5) return null;
  const f = (r: HistRow[]) => xgWeighted(r.map((x) => Number(x.corners_for))), g = (r: HistRow[]) => xgWeighted(r.map((x) => Number(x.corners_against)));
  const all: Mu = { home: (f(h) + g(a)) / 2, away: (f(a) + g(h)) / 2 }, venue: Mu = { home: (f(hv) + g(av)) / 2, away: (f(av) + g(hv)) / 2 };
  const goals = (r: HistRow[], k: "goals_for" | "goals_against") => (r.every((x) => x[k] !== null) ? xgWeighted(r.map((x) => Number(x[k]))) : NaN);
  const lambda = { home: (goals(hv, "goals_for") + goals(av, "goals_against")) / 2, away: (goals(av, "goals_for") + goals(hv, "goals_against")) / 2 };
  const h20 = get(home, before, 20), a20 = get(away, before, 20);
  const long: Mu = { home: (avg(h20.map((x) => Number(x.corners_for))) + avg(a20.map((x) => Number(x.corners_against)))) / 2, away: (avg(a20.map((x) => Number(x.corners_for))) + avg(h20.map((x) => Number(x.corners_against)))) / 2 };
  const edge = (m: Mu): Mu => ({ home: m.home + homeEdge / 2, away: Math.max(0.5, m.away - homeEdge / 2) });
  return { dang_dung: tiltCornersByGoals(all, lambda), loi_the_san: edge(all), theo_san: venue, tron_50_50: { home: (all.home + venue.home) / 2, away: (all.away + venue.away) / 2 }, "20_tran_loi_the": edge(long) };
}

export interface FormulaScore { formula: CornerFormula; matches: number; diffError: number; totalError: number; sideHit: number }
export function scoreFormulas(history: HistRow[], leagueOf: Map<string, string>): FormulaScore[] {
  const get = index(history);
  const games = history.filter((r) => r.is_home === true).sort((x, y) => x.match_date.localeCompare(y.match_date));
  // Loi the san cua giai = trung binh (goc nha - goc khach) cua cac tran TRUOC do (cong don, khong nhin truoc).
  const sum = new Map<string, { d: number; n: number }>();
  const acc = new Map<CornerFormula, { n: number; diff: number; total: number; hit: number; decided: number }>(CORNER_FORMULAS.map((k) => [k, { n: 0, diff: 0, total: 0, hit: 0, decided: 0 }]));
  for (let i = 0; i < games.length; ) {
    const day = games[i].match_date, today: HistRow[] = [];
    while (i < games.length && games[i].match_date === day) today.push(games[i++]);
    for (const m of today) {
      const s = sum.get(leagueOf.get(m.team) ?? "?");
      if (!s || s.n < 50) continue;
      const models = cornerModels(get, m.team, m.opponent, day, s.d / s.n);
      if (!models) continue;
      const hc = Number(m.corners_for), ac = Number(m.corners_against);
      for (const k of CORNER_FORMULAS) {
        const p = models[k], a = acc.get(k)!;
        a.n++; a.diff += Math.abs(p.home - p.away - (hc - ac)); a.total += Math.abs(p.home + p.away - hc - ac);
        if (hc !== ac) { a.decided++; if ((p.home > p.away) === (hc > ac)) a.hit++; }
      }
    }
    for (const m of today) { const lg = leagueOf.get(m.team) ?? "?", s = sum.get(lg) ?? { d: 0, n: 0 }; s.d += Number(m.corners_for) - Number(m.corners_against); s.n++; sum.set(lg, s); }
  }
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return CORNER_FORMULAS.map((formula) => { const a = acc.get(formula)!; return { formula, matches: a.n, diffError: r3(a.n ? a.diff / a.n : 0), totalError: r3(a.n ? a.total / a.n : 0), sideHit: r3(a.decided ? a.hit / a.decided : 0) }; });
}

/** Xac suat thang (bo phan hoa keo) cua phia thu nhat. */
function winProb(mu: Mu, market: "AH" | "OU", line: number): number {
  const m = countMatrix(mu.home, mu.away);
  let w = 0, l = 0;
  const weight: Record<string, [number, number]> = { WIN: [1, 0], HALF_WIN: [0.5, 0], PUSH: [0, 0], HALF_LOSE: [0, 0.5], LOSE: [0, 1] };
  m.forEach((row, h) => row.forEach((p, a) => { const [x, y] = weight[settleBet(market, market === "AH" ? "HOME" : "OVER", line, h, a)]; w += p * x; l += p * y; }));
  return w + l > 0 ? w / (w + l) : 0.5;
}
const devig = (a: number, b: number) => (1 / a) / (1 / a + 1 / b);
const round = (x: number) => Math.round(Math.min(0.999, Math.max(0.001, x)) * 10000) / 10000;

/** Cham keo goc/the da luu cua cac tran da kiem toan. `cardMean` = trung binh tong the moi tran (chua co mo hinh the theo doi o day). */
export function sideOutcomes(audited: Audited[], history: HistRow[], cardMean: number | null): { rows: SideOutcome[]; skipped: number } {
  const get = index(history), rows: SideOutcome[] = [];
  let skipped = 0;
  const add = (match_id: string, market: SideOutcome["market"], sel: [string, string], line: number, odds: [number, number], pModel: number, actual: Mu, kind: "AH" | "OU") => {
    const pMarket = devig(odds[0], odds[1]);
    sel.forEach((s, i) => rows.push({ match_id, market, selection: `${s}_${kind === "AH" && i === 1 ? -line : line}`, model_prob: round(i ? 1 - pModel : pModel), final_prob: round(i ? 1 - pModel : pModel),
      market_prob: round(i ? 1 - pMarket : pMarket), result: settleBet(kind, s, kind === "AH" && i === 1 ? -line : line, actual.home, actual.away) }));
  };
  for (const a of audited) {
    const s = a.side;
    const models = a.corners ? cornerModels(get, a.home_id, a.away_id, a.match_date, 0) : null;
    if (a.corners && models) {
      const mu = models.dang_dung;
      const hl = num(s.corner_handicap_line), ho = num(s.corner_odds_home), ao = num(s.corner_odds_away);
      // Luu: so duong = nha chap; settleBet: so am = nha chap.
      if (hl !== null && ho && ao) add(a.match_id, "CORNER_AH", ["HOME", "AWAY"], hl === 0 ? 0 : -hl, [ho, ao], winProb(mu, "AH", -hl), a.corners, "AH");
      const ou = num(s.corner_ou_line), oo = num(s.corner_odds_over), uo = num(s.corner_odds_under);
      if (ou !== null && oo && uo) add(a.match_id, "CORNER_OU", ["OVER", "UNDER"], ou, [oo, uo], winProb(mu, "OU", ou), a.corners, "OU");
    } else if (a.corners && (num(s.corner_ou_line) !== null || num(s.corner_handicap_line) !== null)) skipped++;
    const cl = num(s.card_ou_line), co = num(s.card_odds_over), cu = num(s.card_odds_under);
    if (a.cards !== null && cl !== null && co && cu && cardMean) add(a.match_id, "CARD_OU", ["OVER", "UNDER"], cl, [co, cu], winProb({ home: cardMean / 2, away: cardMean / 2 }, "OU", cl), { home: a.cards, away: 0 }, "OU");
  }
  return { rows, skipped };
}

export interface MarketScore { market: string; bets: number; modelBrier: number; marketBrier: number }
/** Brier mo hinh so voi nha cai theo tung thi truong (chi tinh cua thang/thua tron). Thap hon = tot hon. */
export function scoreMarkets(rows: { market: string; model_prob: number; market_prob: number | null; result: string | null }[]): MarketScore[] {
  const acc = new Map<string, { n: number; m: number; k: number }>();
  for (const r of rows) {
    const y = r.result === "WIN" ? 1 : r.result === "LOSE" ? 0 : null;
    if (y === null || r.market_prob === null) continue;
    const a = acc.get(r.market) ?? { n: 0, m: 0, k: 0 };
    a.n++; a.m += (Number(r.model_prob) - y) ** 2; a.k += (Number(r.market_prob) - y) ** 2; acc.set(r.market, a);
  }
  return [...acc].sort().map(([market, a]) => ({ market, bets: a.n, modelBrier: Math.round((a.m / a.n) * 1000) / 1000, marketBrier: Math.round((a.k / a.n) * 1000) / 1000 }));
}

export function learningText(r: { run_date: string; formulas: FormulaScore[]; markets: MarketScore[]; data: Record<string, number> }): string {
  return [
    `TU HOC (chay ngay ${r.run_date}) - khong tu doi mo hinh`,
    `Du lieu: ${Object.entries(r.data).map(([k, v]) => `${k}=${v}`).join(", ")}`,
    "Cong thuc goc (sai so chenh / sai so tong / dung ben):",
    ...r.formulas.map((f) => `- ${f.formula}: ${f.diffError} / ${f.totalError} / ${(f.sideHit * 100).toFixed(1)}% (${f.matches} tran)`),
    "Du bao so voi nha cai (Brier, thap hon la tot):",
    ...r.markets.map((m) => `- ${m.market}: mo hinh ${m.modelBrier}, nha cai ${m.marketBrier} (${m.bets} cua)`),
  ].join("\n");
}
