// KEO GOC + THE PHAT (Chap chau A va Tai/Xiu cho moi loai). MODULE RIENG, CHUA NOI VAO DU AN.
// Ham thuan, khong goi mang, khong sua engine/. Tai dung: ma tran + settle chau A (engine/poisson.ts), de-vig + pha 30/70 (engine/devig.ts), CCRI (engine/ccri.ts).
// Khi chinh chu duyet: (1) them "CORNER_AH" | "CORNER_OU" | "CARD_AH" | "CARD_OU" vao MarketCode (engine/market.ts), (2) nap odds goc/the vao oddsAnalysis, (3) goi cornerCardCandidates()
// roi gop vao danh sach ung vien truoc assignTiers (cung Edge 3%/2% va san odds 1.85/1.75).
import { asianHandicapHome, asianTotalOver, winEquivalent } from "../engine/poisson.ts";
import type { Matrix } from "../engine/poisson.ts";
import { blend, DEFAULT_MODEL_WEIGHT, devigProportional } from "../engine/devig.ts";
import { expectedCards } from "../engine/ccri.ts";

export type ExtraMarket = "CORNER_AH" | "CORNER_OU" | "CARD_AH" | "CARD_OU";
export type Side = "home" | "away";

/** Cung dang voi engine Candidate de assignTiers dung duoc (chi khac kieu `market`). */
export interface ExtraCandidate {
  market: ExtraMarket; selection: "HOME" | "AWAY" | "OVER" | "UNDER"; line: number;
  odds: number; pModel: number; pMarket: number; pFinal: number; edge: number; backs: Side | null;
}

// ---------------------------------------------------------------- phan phoi dem (goc / the)
/** Binomial am: trung binh mu, do phan tan k (var = mu + mu^2/k). k = Infinity -> Poisson. Chua hieu chuan: tim k bang backtest truoc khi dung that. */
export function countPmf(mu: number, k: number, maxN: number): number[] {
  if (!(mu > 0)) throw new Error("mu phai > 0");
  const out: number[] = new Array(maxN + 1);
  if (!Number.isFinite(k)) {
    out[0] = Math.exp(-mu);
    for (let n = 1; n <= maxN; n++) out[n] = out[n - 1] * mu / n;
  } else {
    if (!(k > 0)) throw new Error("k phai > 0");
    const p = k / (k + mu);
    out[0] = Math.pow(p, k);
    for (let n = 1; n <= maxN; n++) out[n] = out[n - 1] * ((n - 1 + k) / n) * (1 - p);
  }
  return out;
}

/** Ma tran dong thoi (nha, khach), doc lap, da chuan hoa phan bi cat. Cung dang Matrix cua engine nen dung chung asianTotalOver / asianHandicapHome. */
export function countMatrix(muHome: number, muAway: number, kHome = Infinity, kAway = kHome, maxN?: number): Matrix {
  const cap = maxN ?? Math.max(14, Math.ceil(Math.max(muHome, muAway) * 3 + 8));
  const ph = countPmf(muHome, kHome, cap), pa = countPmf(muAway, kAway, cap);
  const m: Matrix = []; let total = 0;
  for (let h = 0; h <= cap; h++) { m[h] = []; for (let a = 0; a <= cap; a++) { m[h][a] = ph[h] * pa[a]; total += m[h][a]; } }
  for (let h = 0; h <= cap; h++) for (let a = 0; a <= cap; a++) m[h][a] /= total;
  return m;
}

// ---------------------------------------------------------------- ky vong dau vao
export interface CornerStats { homeFor: number; homeAgainst: number; awayFor: number; awayAgainst: number }
/** Goc ky vong moi doi: trung binh (doi nay thuong goc + doi kia bi thuong goc), nhan he so san nha. Cac chi so lay tu ~10 tran gan nhat (nguon do chinh chu chon).
 *  homeFactor/awayFactor mac dinh 1 (khong gia dinh san nha) va CHUA hieu chuan. */
export function expectedCorners(s: CornerStats, homeFactor = 1, awayFactor = 1): { home: number; away: number } {
  return { home: ((s.homeFor + s.awayAgainst) / 2) * homeFactor, away: ((s.awayFor + s.homeAgainst) / 2) * awayFactor };
}

/** Nghieng goc theo ky vong ban thang. LOI CU: expectedCorners chi lay trung binh lich su, khong biet doi nao manh hon, nen tran chu nha ap dao (vd lambda 2.10 vs 0.73)
 *  van ra goc nha ~ goc khach, trong khi nha cai chap chu nha 2.5 goc -> Edge "ao" +7.6% o cua khach +2.5. Sua: nhan he so (2*ty_le_lambda)^gamma cho moi doi roi
 *  chuan hoa lai de TONG goc khong doi (Tai/Xiu goc giu nguyen). gamma = 0 -> khong nghieng. gamma CHUA hieu chuan: chinh sau khi co du lieu goc that (backtest). */
export const CORNER_TILT_GAMMA = 0.35;
export function tiltCornersByGoals(mu: { home: number; away: number }, lambda: { home: number; away: number }, gamma = CORNER_TILT_GAMMA): { home: number; away: number } {
  const { home: lh, away: la } = lambda;
  if (!(lh > 0) || !(la > 0) || !Number.isFinite(lh) || !Number.isFinite(la) || !(gamma > 0)) return mu;   // thieu lambda -> khong doan, giu nguyen
  const share = lh / (lh + la);
  const h = mu.home * Math.pow(2 * share, gamma), a = mu.away * Math.pow(2 * (1 - share), gamma);
  const k = (mu.home + mu.away) / (h + a);
  return { home: h * k, away: a * k };
}

export interface CardInputs { yellowRefAvg: number; redRefAvg: number; totalFouls: number; leagueAvgTotalFouls: number; tension?: number; homeShare?: number }
/** The ky vong: tai dung expectedCards (engine/ccri.ts, he so pham loi 0.85-1.15). homeShare = ty le the cua nha (mac dinh 0.5, chia deu). Dem the theo quy uoc cua nha cai (vang = 1, do = 1 hoac 2 tuy nha cai: chinh chu chot). */
export function expectedCardSplit(c: CardInputs): { home: number; away: number; total: number } {
  const total = expectedCards(c.yellowRefAvg, c.redRefAvg, c.totalFouls, c.leagueAvgTotalFouls, c.tension ?? 1);
  const hs = c.homeShare ?? 0.5;
  return { home: total * hs, away: total * (1 - hs), total };
}

// ---------------------------------------------------------------- ung vien
export interface ExtraMarketInput {
  mu: { home: number; away: number };
  dispersion?: { home: number; away: number };            // k binomial am; bo trong = Poisson
  ah?: { line: number; home: number; away: number };       // line theo doi NHA (am = nha chap), gia thap phan
  ou?: { line: number; over: number; under: number };
}

function mk(market: ExtraMarket, selection: ExtraCandidate["selection"], line: number, odds: number, pModel: number, pMarket: number, backs: Side | null, w: number, shrink: number): ExtraCandidate {
  const pm = pModel + (pMarket - pModel) * shrink;
  const pFinal = blend(pm, pMarket, w);
  return { market, selection, line, odds, pModel: pm, pMarket, pFinal, edge: pFinal - pMarket, backs };
}

/** Sinh ung vien Chap + Tai/Xiu cho MOT loai (goc hoac the). Cong thuc y het engine: p_cuoi = w*p_mo_hinh + (1-w)*p_thi_truong (da de-vig), Edge = p_cuoi - p_thi_truong. */
export function extraCandidates(kind: "CORNER" | "CARD", inp: ExtraMarketInput, w = DEFAULT_MODEL_WEIGHT, shrink = 0): ExtraCandidate[] {
  const mat = countMatrix(inp.mu.home, inp.mu.away, inp.dispersion?.home ?? Infinity, inp.dispersion?.away ?? inp.dispersion?.home ?? Infinity);
  const AH = `${kind}_AH` as ExtraMarket, OU = `${kind}_OU` as ExtraMarket;
  const out: ExtraCandidate[] = [];
  if (inp.ah) {
    const home = winEquivalent(asianHandicapHome(mat, inp.ah.line));
    const [pmh, pma] = devigProportional([inp.ah.home, inp.ah.away]);
    out.push(mk(AH, "HOME", inp.ah.line, inp.ah.home, home, pmh, "home", w, shrink));
    out.push(mk(AH, "AWAY", inp.ah.line, inp.ah.away, 1 - home, pma, "away", w, shrink));
  }
  if (inp.ou) {
    const over = winEquivalent(asianTotalOver(mat, inp.ou.line));
    const [pmo, pmu] = devigProportional([inp.ou.over, inp.ou.under]);
    out.push(mk(OU, "OVER", inp.ou.line, inp.ou.over, over, pmo, null, w, shrink));
    out.push(mk(OU, "UNDER", inp.ou.line, inp.ou.under, 1 - over, pmu, null, w, shrink));
  }
  return out;
}

/** Goc + the cung luc. Mot loai thieu odds thi bo qua (khong doan). */
export function cornerCardCandidates(i: { corners?: ExtraMarketInput; cards?: ExtraMarketInput }, w = DEFAULT_MODEL_WEIGHT, shrink = 0): ExtraCandidate[] {
  return [...(i.corners ? extraCandidates("CORNER", i.corners, w, shrink) : []), ...(i.cards ? extraCandidates("CARD", i.cards, w, shrink) : [])];
}
