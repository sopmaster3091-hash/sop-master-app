// Bo bien nha cai, pha xac suat, tinh Edge. Quyet dinh 15.3C.

/** Chia 1/odds cho tong 1/odds cua moi cua trong thi truong (de-vig ty le). */
export function devigProportional(odds: number[]): number[] {
  if (odds.some((o) => !(o > 1))) throw new Error("odds phai > 1");
  const implied = odds.map((o) => 1 / o);
  const sum = implied.reduce((s, x) => s + x, 0);
  return implied.map((x) => x / sum);
}

export const DEFAULT_MODEL_WEIGHT = 0.3; // khoi diem, tang dan khi backtest tot hon thi truong

/** p_cuoi = w * p_mo_hinh + (1 - w) * p_thi_truong. */
export function blend(pModel: number, pMarket: number, weight = DEFAULT_MODEL_WEIGHT): number {
  if (weight < 0 || weight > 1) throw new Error("weight ngoai [0,1]");
  return weight * pModel + (1 - weight) * pMarket;
}

/** Edge = p_cuoi - p_thi_truong (da bo bien). Don vi: xac suat (0.03 = 3%). */
export function edge(pFinal: number, pMarketDevig: number): number {
  return pFinal - pMarketDevig;
}

/** Edge sau pha 30/70 bang w * (p_mo_hinh - p_thi_truong): giai thich nguong. */
export function modelGapForEdge(requiredEdge: number, weight = DEFAULT_MODEL_WEIGHT): number {
  return requiredEdge / weight;
}

/** Xac suat hoa von cua odds (1/odds). */
export function breakeven(odds: number): number {
  return 1 / odds;
}

export const THRESHOLDS = {
  tier1Edge: 0.03,
  tier2Edge: 0.02,
  // Sàn odds thập phân (SOP: Tầng 1 lý tưởng 1.85-2.05, Tầng 2 1.75-1.95). Chỉ đặt sàn, không chặn trần.
  tier1MinOdds: 1.85,
  tier2MinOdds: 1.75,
  parlayLegEdge: 0.035,
  parlayLegProb: 0.60,
  parlayTotalEdge: 0.06,
} as const;
