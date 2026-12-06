// Cac he so ngu canh: san nha, H2H, phong ngu, dong luc, TSS, thoi tiet, doi HLV.
import { clamp } from "./xg.ts";

export const homeAdvantage = (leagueHomeAvgXg = 1.45, leagueAwayAvgXg = 1.15): number => leagueHomeAvgXg / leagueAwayAvgXg;

export function h2hFactors(netDiffWeighted: number, homeMgrWinRate: number, awayMgrWinRate: number) {
  const impact = 0.05 * netDiffWeighted + 0.05 * (homeMgrWinRate - awayMgrWinRate);
  return { home: clamp(1 + impact, 0.85, 1.15), away: clamp(1 - impact, 0.85, 1.15) };
}

export const defensivePenalty = (defensiveErrors: number, keyFoulsAvg: number): number =>
  0.04 * defensiveErrors + (keyFoulsAvg > 2.0 ? 0.05 : 0);

export type PitchWeather = "NORMAL" | "RAIN" | "SNOW" | "BAD_PITCH";
export const WPF: Record<PitchWeather, number> = { NORMAL: 1.0, RAIN: 0.9, SNOW: 0.85, BAD_PITCH: 0.88 };

export type StyleMatchup = "pressing_vs_lowblock" | "possession_vs_counter" | "neutral";
export function tss(m: StyleMatchup): { home: number; away: number } {
  if (m === "pressing_vs_lowblock") return { home: 1.05, away: 0.95 };
  if (m === "possession_vs_counter") return { home: 0.95, away: 1.08 };
  return { home: 1, away: 1 };
}

export interface MotivationInput {
  racingForTop: boolean;          // dua top 8 league phase / C1
  topRivalLost: boolean;
  relegationBattle: boolean;      // bottom 4-5
  bottomRivalWon: boolean;
  pointsGapToTarget: number;      // diem toi moc (vo dich, top 4, duong xuong hang)
}
/** 1.15 dua top, 1.20 dua tru hang; chi bat khi khoang cach diem <= 3 (can thang). */
export function motivationFactor(i: MotivationInput): number {
  if (i.pointsGapToTarget > 3) return 1.0;
  if (i.relegationBattle && i.bottomRivalWon) return 1.2;
  if (i.racingForTop && i.topRivalLost) return 1.15;
  return 1.0;
}

/** D6: doi HLV trong 3 tran gan nhat thi bien an toan +-10% vao Fair Line. */
export function coachChangeActive(matchesSinceAppointment: number): boolean {
  return matchesSinceAppointment < 3;
}
export const COACH_CHANGE_SAFETY_MARGIN = 0.1;
