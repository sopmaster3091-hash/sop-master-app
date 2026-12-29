// Tang 4: ty so chinh xac. Ham thuan.
import { DC_RHO, scoreMatrix } from "./poisson.ts";
import { blend, DEFAULT_MODEL_WEIGHT, devigProportional } from "./devig.ts";
import type { BetResult } from "./settle.ts";

/** Muc TAM, chua backtest: chi chon ty so khi Edge >= 1 diem % (mo hinh lech thi truong >= 3,3 diem %). */
export const SCORE_MIN_EDGE = 0.01;

export interface ScoreOdds { score: string; odds: number }
export interface ScoreCandidate { selection: string; home: number; away: number; odds: number; pModel: number; pMarket: number; pFinal: number; edge: number }

/** Bo bien tren CA bang (gom cac o "ty so khac" OHW/OAW/OD), chi tra ve cac ty so cu the. */
export function scoreCandidates(lh: number, la: number, table: ScoreOdds[], w = DEFAULT_MODEL_WEIGHT): ScoreCandidate[] {
  const rows = (table ?? []).filter((r) => r && Number(r.odds) > 1);
  if (!rows.length) return [];
  const market = devigProportional(rows.map((r) => Number(r.odds)));
  const m = scoreMatrix(lh, la, 10, DC_RHO);
  const out: ScoreCandidate[] = [];
  rows.forEach((r, i) => {
    const x = /^(\d+)-(\d+)$/.exec(String(r.score));
    if (!x) return;
    const home = Number(x[1]), away = Number(x[2]), pModel = m[home]?.[away] ?? 0, pFinal = blend(pModel, market[i], w);
    out.push({ selection: `${home}-${away}`, home, away, odds: Number(r.odds), pModel, pMarket: market[i], pFinal, edge: pFinal - market[i] });
  });
  return out;
}

/** Ty so Edge cao nhat dat nguong. Bang phai du (>= 10 cua), thieu thi bo biên sai. */
export function pickScore(lh: number, la: number, table: ScoreOdds[], stake: number) {
  if (!(stake > 0) || (table?.length ?? 0) < 10) return null;
  const best = scoreCandidates(lh, la, table).filter((c) => c.edge >= SCORE_MIN_EDGE).sort((a, b) => b.edge - a.edge || b.pFinal - a.pFinal)[0];
  return best ? { tier: 4, market: "CS", market_code: `CS_${best.selection}`, selection: best.selection, line: null, odds: best.odds, stake,
    p_model: best.pModel, p_market: best.pMarket, p_final: best.pFinal, edge: best.edge } : null;
}

export function settleScore(selection: string, ftH: number, ftA: number): BetResult | null {
  const x = /^(\d+)-(\d+)$/.exec(String(selection));
  return x ? (Number(x[1]) === ftH && Number(x[2]) === ftA ? "WIN" : "LOSE") : null;
}
