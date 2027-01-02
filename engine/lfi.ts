// LFI (chi so met moi). Quyet dinh 15.3B. LFI CAO = MET.
export type CompetitionKind =
  | "european_cup"          // C1, C2, C3
  | "domestic_league"       // VDQG
  | "national_cup"
  | "league_cup"
  | "youth"                 // doi U / du bi
  | "intl_competitive"      // vong loai, Nations League, giai chinh thuc
  | "intl_friendly";

export const K_COMP: Record<CompetitionKind, number> = {
  european_cup: 1.0,
  domestic_league: 0.85,
  national_cup: 0.7,
  league_cup: 0.5,
  intl_competitive: 1.0,
  intl_friendly: 0.6,
  youth: 0.7,   // doi U / du bi: uoc luong, chua backtest
};

export interface MinuteEntry { minutes: number; kind: CompetitionKind; daysAgo: number }

/** Phut co trong so K_comp trong cua so 7 hoac 14 ngay. */
export function weightedMinutes(entries: MinuteEntry[], windowDays: 7 | 14): number {
  return entries
    .filter((e) => e.daysAgo >= 0 && e.daysAgo < windowDays)
    .reduce((s, e) => s + e.minutes * K_COMP[e.kind], 0);
}

/** Tai_i = 0.6 * (Phut_7d / 270) + 0.4 * (Phut_14d / 540). */
export function playerLoad(minutes7d: number, minutes14d: number): number {
  return 0.6 * (minutes7d / 270) + 0.4 * (minutes14d / 540);
}

export type TravelContext =
  | "none"
  | "intercontinental_or_tz5"   // khac chau luc hoac lech tu 5 mui gio trong 4 ngay
  | "same_continent_tz2"        // cung chau luc, lech tu 2 mui gio
  | "called_up_not_played"      // duoc goi len doi tuyen nhung khong ra san
  | "europe_away";              // da cup chau Au san khach (bay sang nuoc khac); san nha khong tinh

export const TRAVEL_PENALTY: Record<TravelContext, number> = {
  none: 0,
  intercontinental_or_tz5: 0.1,
  same_continent_tz2: 0.05,
  called_up_not_played: 0.03,
  europe_away: 0.05,           // moc uoc luong, chua backtest
};

export interface PlayerFatigueInput {
  entries: MinuteEntry[];
  travel: TravelContext;
  /** Tong phut thuc 45 ngay (cong don). */
  minutes45d?: number;
}

/** Qua tai tich luy: tren 720 phut/45 ngay +3% tai, tren 810 +6%. Moc uoc luong, chua hieu chinh. */
export const overloadFactor = (minutes45d: number): number => (minutes45d > 810 ? 1.06 : minutes45d > 720 ? 1.03 : 1);

/** LFI = trung binh tai tung cau thu * (1 + Travel_Penalty cua cau thu do). */
export function lfi(starters: PlayerFatigueInput[]): number {
  if (starters.length === 0) throw new Error("can it nhat 1 cau thu");
  const loads = starters.map((p) => {
    const load = playerLoad(weightedMinutes(p.entries, 7), weightedMinutes(p.entries, 14));
    return load * (1 + TRAVEL_PENALTY[p.travel]) * overloadFactor(p.minutes45d ?? 0);
  });
  return loads.reduce((s, x) => s + x, 0) / loads.length;
}

/** Chuyen di cup chau Au con anh huong trong bao nhieu ngay (T5 -> T2 = 4 ngay). */
export const EUROPE_TRIP_DAYS = 4;

export const LFI_WARN = 0.55;
export const LFI_E07 = 0.75;

export type LfiLevel = "ok" | "warn" | "E-07";
export function lfiLevel(value: number): LfiLevel {
  if (value > LFI_E07) return "E-07"; // 'LFI > 0.75' theo Bo B goc
  if (value >= LFI_WARN) return "warn";
  return "ok";
}

/** E-07: giam 15% xG hiep 2. halfShare = ty trong xG cua hiep 2 (gia dinh 0.5). */
export function e07XgMultiplier(halfShare = 0.5): number {
  return 1 - 0.15 * halfShare;
}

/** Do ton suc tung nguoi, don vi "tran/tuan": 70% phut 7 ngay (/90) + 30% phut 14 ngay (/180), phut da nhan K_comp. */
export const fatigueUnits = (k7: number, k14: number): number => 0.7 * (k7 / 90) + 0.3 * (k14 / 180);
/**
 * He so xG theo chenh lech met moi hai doi (trung binh 11 nguoi), chan +-5%.
 * Backtest mua 2025/26 (EPL, La Liga, Serie A; 2.064 luot doi): tac dong tren xG khong khac 0, nen he so = 0 (tat).
 * Backtest lai khi co them du lieu truoc khi bat.
 */
export const FATIGUE_COEF = 0;
export const fatigueXgFactor = (own: number, opp: number, coef: number = FATIGUE_COEF): number => 1 - Math.max(-0.05, Math.min(0.05, coef * (own - opp)));
