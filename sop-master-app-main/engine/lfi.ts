// LFI (chi so met moi). Quyet dinh 15.3B. LFI CAO = MET.
export type CompetitionKind =
  | "european_cup"          // C1, C2, C3
  | "domestic_league"       // VDQG
  | "national_cup"
  | "league_cup"
  | "intl_competitive"      // vong loai, Nations League, giai chinh thuc
  | "intl_friendly";

export const K_COMP: Record<CompetitionKind, number> = {
  european_cup: 1.0,
  domestic_league: 0.85,
  national_cup: 0.7,
  league_cup: 0.5,
  intl_competitive: 1.0,
  intl_friendly: 0.6,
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
  | "called_up_not_played";     // duoc goi len doi tuyen nhung khong ra san

export const TRAVEL_PENALTY: Record<TravelContext, number> = {
  none: 0,
  intercontinental_or_tz5: 0.1,
  same_continent_tz2: 0.05,
  called_up_not_played: 0.03,
};

export interface PlayerFatigueInput {
  entries: MinuteEntry[];
  travel: TravelContext;
}

/** LFI = trung binh tai tung cau thu * (1 + Travel_Penalty cua cau thu do). */
export function lfi(starters: PlayerFatigueInput[]): number {
  if (starters.length === 0) throw new Error("can it nhat 1 cau thu");
  const loads = starters.map((p) => {
    const load = playerLoad(weightedMinutes(p.entries, 7), weightedMinutes(p.entries, 14));
    return load * (1 + TRAVEL_PENALTY[p.travel]);
  });
  return loads.reduce((s, x) => s + x, 0) / loads.length;
}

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
