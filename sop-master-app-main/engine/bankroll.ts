// Phanh von theo % sut von trong ngay. Von mo phong 2.000 Coin cap moi ngay. Quyet dinh 15.3F.
export const DAILY_BANKROLL = 2000;

export type BrakeLevel = 0 | 1 | 2 | 3 | 4;

/** pnlSettledToday: lai/lo DA TAT TOAN trong ngay (am = lo). Von dang cuoc chua ra ket qua khong tinh. */
export function brakeLevel(pnlSettledToday: number, bankroll = DAILY_BANKROLL): BrakeLevel {
  const dd = Math.max(0, -pnlSettledToday) / bankroll;
  if (dd < 0.15) return 0;
  if (dd <= 0.25) return 1;
  if (dd <= 0.35) return 2;
  if (dd < 0.5) return 3;
  return 4;
}

export interface TierStakes { t1: number; t2: number; t3: number; t4: number; halted: boolean; tier3Strict: boolean; quickReport?: boolean }

/**
 * 45/35/15/5 Coin moi tran. Muc 2: T1 = 30, T2 = 23.33, khoa T3 va T4.
 * Muc 3 (quyet dinh 15.3F so 1 + 16.2 so 4): chi dung va bao cao nhanh, sau do cuoc lai o muc 2 den het ngay.
 * Vi he thong tu chay khong co nguoi bam "tiep tuc", muc 3 duoc xu ly la muc 2 kem co quickReport.
 * Muc 4 (sut tu 50%): dung han den het ngay.
 */
export function tierStakes(level: BrakeLevel): TierStakes {
  if (level === 0) return { t1: 45, t2: 35, t3: 15, t4: 5, halted: false, tier3Strict: false };
  if (level === 1) return { t1: 45, t2: 35, t3: 15, t4: 5, halted: false, tier3Strict: true };
  if (level === 2) return { t1: 30, t2: 23.33, t3: 0, t4: 0, halted: false, tier3Strict: true };
  if (level === 3) return { t1: 30, t2: 23.33, t3: 0, t4: 0, halted: false, tier3Strict: true, quickReport: true };
  return { t1: 0, t2: 0, t3: 0, t4: 0, halted: true, tier3Strict: true };
}

/** Phanh tuan (SO VI DU, ban chot): 7 ngay <= -1000 thi ngay ke bat dau o muc 2; <= -2000 thi dung va audit. */
export function weeklyBrake(net7dPnl: number): "none" | "start_level_2" | "halt_and_audit" {
  if (net7dPnl <= -2000) return "halt_and_audit";
  if (net7dPnl <= -1000) return "start_level_2";
  return "none";
}

export interface Signal { matchId: string; edge: number; stake: number }

/** Tran von ngay: xep theo Edge giam dan, cat cac tran Edge thap nhat (ma E-05). */
export function capByDailyBankroll(signals: Signal[], available: number): { kept: Signal[]; dropped: Signal[] } {
  const sorted = [...signals].sort((a, b) => b.edge - a.edge);
  const kept: Signal[] = [];
  const dropped: Signal[] = [];
  let used = 0;
  for (const s of sorted) {
    if (used + s.stake <= available + 1e-9) {
      kept.push(s);
      used += s.stake;
    } else dropped.push(s);
  }
  return { kept, dropped };
}

/** Von kha dung = von ngay + lai/lo da tat toan - von dang cuoc. */
export const availableBankroll = (pnlSettled: number, openStakes: number, bankroll = DAILY_BANKROLL): number =>
  bankroll + pnlSettled - openStakes;
