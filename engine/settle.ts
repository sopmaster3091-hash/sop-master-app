// Tat toan cuoc theo ty so FT. Chap chau A va Tai/Xiu co dong 1/4 (tach doi tien thanh hai dong ke nhau).
export type BetResult = "WIN" | "HALF_WIN" | "PUSH" | "HALF_LOSE" | "LOSE";
type Half = "W" | "P" | "L";

const sign = (d: number): Half => (d > 1e-9 ? "W" : d < -1e-9 ? "L" : "P");
const isQuarter = (line: number): boolean => Math.abs(Math.round(line * 2) - line * 2) > 1e-9;
const halves = (line: number): number[] => (isQuarter(line) ? [line - 0.25, line + 0.25] : [line]);

function combine(hs: Half[]): BetResult {
  if (hs.length === 1) return hs[0] === "W" ? "WIN" : hs[0] === "P" ? "PUSH" : "LOSE";
  const w = hs.filter((h) => h === "W").length, l = hs.filter((h) => h === "L").length;
  if (w === 2) return "WIN";
  if (l === 2) return "LOSE";
  if (w === 1 && l === 1) return "PUSH";
  return w === 1 ? "HALF_WIN" : "HALF_LOSE";
}

export function settleBet(market: "1X2" | "AH" | "OU", selection: string, line: number | null, ftHome: number, ftAway: number): BetResult {
  if (market === "1X2") {
    const r = ftHome > ftAway ? "HOME" : ftHome < ftAway ? "AWAY" : "DRAW";
    return r === selection ? "WIN" : "LOSE";
  }
  if (line === null) throw new Error("thieu dong cuoc");
  if (market === "AH") {
    return combine(halves(line).map((l) => sign(selection === "HOME" ? ftHome - ftAway + l : ftAway - ftHome - l)));
  }
  const total = ftHome + ftAway;
  return combine(halves(line).map((l) => sign(selection === "OVER" ? total - l : l - total)));
}

/** He so nhan tien goc: WIN = odds, HALF_WIN = (1+odds)/2, PUSH = 1, HALF_LOSE = 0.5, LOSE = 0. */
export function payoutMultiplier(r: BetResult, odds: number): number {
  return r === "WIN" ? odds : r === "HALF_WIN" ? (1 + odds) / 2 : r === "PUSH" ? 1 : r === "HALF_LOSE" ? 0.5 : 0;
}
export const betPnl = (r: BetResult, odds: number, stake: number): number => stake * (payoutMultiplier(r, odds) - 1);

/** Ve xien: nhan he so cac chan (chan hoa tinh la 1). */
export function parlayPnl(legs: { result: BetResult; odds: number }[], stake: number): number {
  return stake * (legs.reduce((p, l) => p * payoutMultiplier(l.result, l.odds), 1) - 1);
}
