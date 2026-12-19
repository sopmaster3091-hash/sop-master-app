// CCRI (rui ro the phat). Quyet dinh 15.3A: cong thuc cong, trong so pham loi 0.15, nguong 7.5.
export function ccri(yellowRefAvg: number, redRefAvg: number, foulsHome: number, foulsAway: number): number {
  return 0.6 * yellowRefAvg + 1.5 * redRefAvg + 0.15 * (foulsHome + foulsAway);
}

export const CCRI_THRESHOLD = 7.5;
export function ccriFlag(value: number, threshold = CCRI_THRESHOLD): boolean {
  return value >= threshold;
}

/** Expected_Cards = (vang + do TB trong tai) * he so pham loi (gioi han 0.85-1.15) * Tension. */
export function expectedCards(
  yellowRefAvg: number,
  redRefAvg: number,
  totalFoulsBothTeams: number,
  leagueAvgTotalFouls: number,
  tension = 1.0,
): number {
  const factor = Math.min(1.15, Math.max(0.85, totalFoulsBothTeams / leagueAvgTotalFouls));
  return (yellowRefAvg + redRefAvg) * factor * tension;
}

/** Edge the = Expected_Cards tru line the nha cai. Tu 1.0 tro len moi gan nhan keo the. */
export function cardEdge(expected: number, bookmakerLine: number): number {
  return expected - bookmakerLine;
}
