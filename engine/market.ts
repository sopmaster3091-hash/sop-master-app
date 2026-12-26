// Ung vien keo da thi truong: 1X2, Chap chau A, Tai/Xiu. Ham thuan, khong goi mang.
// Quyet dinh 15.3C: bo bien nha cai (de-vig), p_cuoi = 0,30 mo hinh + 0,70 thi truong, Edge = p_cuoi - p_thi_truong.
import { DC_RHO, asianHandicapHome, asianTotalOver, outcome1x2, scoreMatrix, winEquivalent } from "./poisson.ts";
import { blend, DEFAULT_MODEL_WEIGHT, devigProportional } from "./devig.ts";
import { COACH_CHANGE_SAFETY_MARGIN } from "./context.ts";

export type MarketCode = "1X2" | "AH" | "OU" | "CORNER_AH" | "CORNER_OU" | "CARD_AH" | "CARD_OU";
export type Selection = "HOME" | "DRAW" | "AWAY" | "OVER" | "UNDER";
export type Side = "home" | "away";

export interface MarketInput {
  x12?: { odds: { home: number; draw: number; away: number }; probs: { home: number; draw: number; away: number } };
  ah?: { line: number; home: number; away: number };   // line = chap tinh theo doi nha (am = nha chap)
  ou?: { line: number; over: number; under: number };
}

export interface Candidate {
  market: MarketCode; selection: Selection; line: number | null;
  odds: number; pModel: number; pMarket: number; pFinal: number; edge: number;
  backs: Side | null;   // doi duoc ung ho (null voi Hoa, Tai/Xiu)
}

export const candidateCode = (c: Pick<Candidate, "market" | "selection" | "line">): string =>
  c.market === "1X2" ? `1X2_${c.selection}` : `${c.market}_${c.selection}_${c.line}`;

function mk(market: MarketCode, selection: Selection, line: number | null, odds: number, pModel: number, pMarket: number, backs: Side | null, w: number, shrink: number): Candidate {
  const pm = pModel + (pMarket - pModel) * shrink; // bien an toan D6: keo mo hinh ve phia thi truong
  const pFinal = blend(pm, pMarket, w);
  return { market, selection, line, odds, pModel: pm, pMarket, pFinal, edge: pFinal - pMarket, backs };
}

/** shrink = 0 binh thuong; 0.10 khi D6 (doi HLV trong 3 tran gan nhat, quyet dinh muc 14.3 so 12). */
export function modelCandidates(lambdaHome: number, lambdaAway: number, m: MarketInput, w = DEFAULT_MODEL_WEIGHT, shrink = 0): Candidate[] {
  const mat = scoreMatrix(lambdaHome, lambdaAway, 10, DC_RHO);
  const out: Candidate[] = [];
  if (m.x12) {
    const p = outcome1x2(mat);
    out.push(mk("1X2", "HOME", null, m.x12.odds.home, p.home, m.x12.probs.home, "home", w, shrink));
    out.push(mk("1X2", "DRAW", null, m.x12.odds.draw, p.draw, m.x12.probs.draw, null, w, shrink));
    out.push(mk("1X2", "AWAY", null, m.x12.odds.away, p.away, m.x12.probs.away, "away", w, shrink));
  }
  if (m.ah) {
    const home = winEquivalent(asianHandicapHome(mat, m.ah.line));
    const [pmh, pma] = devigProportional([m.ah.home, m.ah.away]);
    out.push(mk("AH", "HOME", m.ah.line, m.ah.home, home, pmh, "home", w, shrink));
    out.push(mk("AH", "AWAY", m.ah.line, m.ah.away, 1 - home, pma, "away", w, shrink));
  }
  if (m.ou) {
    const over = winEquivalent(asianTotalOver(mat, m.ou.line));
    const [pmo, pmu] = devigProportional([m.ou.over, m.ou.under]);
    out.push(mk("OU", "OVER", m.ou.line, m.ou.over, over, pmo, null, w, shrink));
    out.push(mk("OU", "UNDER", m.ou.line, m.ou.under, 1 - over, pmu, null, w, shrink));
  }
  return out;
}

export const D6_SHRINK = COACH_CHANGE_SAFETY_MARGIN;
