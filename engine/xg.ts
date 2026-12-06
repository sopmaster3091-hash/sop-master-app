// xG co trong so thoi gian va trong so doi thu. Quyet dinh 15.3E.

export interface PastMatch { xg: number; opponentXgaSeason?: number; opponentElo?: number }

export function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Cong thuc 1: 0.50 * 5 tran gan nhat + 0.30 * 5 tran giua + 0.20 * cac tran cu hon.
 *  Dau vao sap xep moi nhat truoc. Nhom thieu thi chia lai trong so cho cac nhom co. */
export function xgWeighted(xgNewestFirst: number[]): number {
  const groups = [xgNewestFirst.slice(0, 5), xgNewestFirst.slice(5, 10), xgNewestFirst.slice(10)];
  const weights = [0.5, 0.3, 0.2];
  let num = 0, den = 0;
  groups.forEach((g, i) => {
    if (g.length > 0) {
      num += weights[i] * mean(g);
      den += weights[i];
    }
  });
  if (den === 0) throw new Error("khong co tran nao");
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
