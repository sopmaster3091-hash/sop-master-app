// Xien Tang 3 (2 hoac 3 chan) va Tang 4 (4 den 6 chan). Quyet dinh 14.3 so 4, 16.2 so 3.
export interface Leg {
  matchId: string;
  kickoff: Date;
  odds: number;
  pFinal: number;
  edge: number;
  lineupVerified: boolean;
}

export const PARLAY = {
  maxKickoffSpreadMin: 55,
  // Chan xien cao hon Tang 1 mot chut (Tang 1: p_cuoi >= 0.57, Edge >= 3%) vi xien phai trung nhieu tran. Truoc day 0.72 nen gan nhu khong ghep duoc ve nao.
  legMinProb: 0.55,
  legMinEdge: 0.032,
  legMinOdds: 1.31, // chan xien duoc phep gia thap hon san Tang 1-2
  totalMinEdge: 0.06,
  tier3Legs: [2, 3] as const,
  tier4MaxLegs: 6,
  tier3MinGrossOdds: 1.7, // ha tu 1.90 vi cac chan chac chan co odds thap (~1.3-1.4); Tang 3 khong con tran tren
  lockMinutesBeforeFirstKickoff: 5,
} as const;

export const totalEdge = (legs: Leg[]): number => legs.reduce((p, l) => p * (1 + l.edge), 1) - 1;
export const grossOdds = (legs: Leg[]): number => legs.reduce((p, l) => p * l.odds, 1);

export function kickoffSpreadMinutes(legs: Leg[]): number {
  const t = legs.map((l) => l.kickoff.getTime());
  return (Math.max(...t) - Math.min(...t)) / 60000;
}

export type ParlayVerdict = { ok: true } | { ok: false; code: "E-02" | "E-06" | "RULE"; reason: string };

export function checkParlay(legs: Leg[], tier: 3 | 4): ParlayVerdict {
  const n = legs.length;
  if (tier === 3 && !(PARLAY.tier3Legs as readonly number[]).includes(n))
    return { ok: false, code: "RULE", reason: "Tang 3 chi Xien 2 hoac 3" };
  if (tier === 4 && (n < 4 || n > PARLAY.tier4MaxLegs))
    return { ok: false, code: "RULE", reason: "Tang 4 xien tu 4 den 6 chan" };
  if (new Set(legs.map((l) => l.matchId)).size !== n)
    return { ok: false, code: "RULE", reason: "Khong ghep 2 keo cua cung 1 tran" };
  if (legs.some((l) => !l.lineupVerified)) return { ok: false, code: "E-02", reason: "Thieu doi hinh mot chan" };
  if (kickoffSpreadMinutes(legs) > PARLAY.maxKickoffSpreadMin)
    return { ok: false, code: "E-06", reason: "Chan xien lech hon 55 phut" };
  if (legs.some((l) => l.pFinal < PARLAY.legMinProb || l.edge < PARLAY.legMinEdge || l.odds < PARLAY.legMinOdds))
    return { ok: false, code: "RULE", reason: "Mot chan khong dat Win Rate/Edge toi thieu" };
  if (totalEdge(legs) < PARLAY.totalMinEdge) return { ok: false, code: "RULE", reason: "Tong Edge duoi 0.06" };
  if (tier === 3) {
    const g = grossOdds(legs);
    if (g < PARLAY.tier3MinGrossOdds)
      return { ok: false, code: "RULE", reason: "Odds gop duoi san Tang 3" };
  }
  return { ok: true };
}

/** Han chot ve xien = gio da chan dau tien tru 5 phut. Chot khi chan cuoi cung xac minh xong doi hinh. */
export function parlayLockDeadline(legs: Leg[]): Date {
  const first = Math.min(...legs.map((l) => l.kickoff.getTime()));
  return new Date(first - PARLAY.lockMinutesBeforeFirstKickoff * 60000);
}
