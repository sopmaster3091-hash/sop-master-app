// xG co trong so thoi gian va trong so doi thu. Quyet dinh 15.3E.

export interface PastMatch { xg: number; opponentXgaSeason?: number; opponentElo?: number }

export function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** So tran toi da va trong so theo TUNG TRAN (phuong an B): 5 tran gan nhat moi tran 0.10, 5 tran cu hon moi tran 0.06.
 *  Dau vao sap xep moi nhat truoc. Thieu tran thi chuan hoa lai tren so tran co (tran le khong bi nang qua). */
/** TRONG SO THEO TUNG TRAN (khac CT3 H2H, xem engine/h2h3d.ts: o do trong so theo NHOM 50/30/20 vi chi co toi da 5 tran). */
export const XG_MAX_GAMES = 10;
export const XG_RECENT_WEIGHT = 0.1;
export const XG_OLDER_WEIGHT = 0.06;

export function xgWeighted(xgNewestFirst: number[]): number {
  const xs = xgNewestFirst.slice(0, XG_MAX_GAMES);
  if (xs.length === 0) throw new Error("khong co tran nao");
  let num = 0, den = 0;
  xs.forEach((x, i) => {
    const w = i < 5 ? XG_RECENT_WEIGHT : XG_OLDER_WEIGHT;
    num += w * x;
    den += w;
  });
  return num / den;
}

/** Cung giai: xG * (xGA trung binh giai / xGA mua cua doi thu), gioi han 0.75 den 1.30. */
export function opponentFactorSameLeague(leagueAvgXga: number, opponentXgaSeason: number): number {
  return clamp(leagueAvgXga / opponentXgaSeason, 0.75, 1.3);
}

/** Khac giai (cup): 10^(chenh Elo / 2000), gioi han 0.75 den 1.30. Doi thu manh hon thi nhan len. */
export function opponentFactorByElo(eloOpponent: number, eloTeam: number): number {
  return clamp(Math.pow(10, (eloOpponent - eloTeam) / 2000), 0.75, 1.3);
}

/** Lambda cua mot doi: tan cong * phong ngu doi thu / trung binh giai * cac he so. */
export function lambdaFrom(
  attackXg: number,
  opponentDefenceXga: number,
  leagueAvgGoals: number,
  multipliers: number[] = [],
  additive = 0,
): number {
  const base = (attackXg * opponentDefenceXga) / leagueAvgGoals;
  const m = multipliers.reduce((p, x) => p * x, 1);
  return Math.max(0.05, base * m + additive);
}
