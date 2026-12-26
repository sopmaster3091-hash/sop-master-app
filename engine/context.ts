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
export interface WeatherFlags { rain: boolean; snow: boolean; badPitch: boolean; rainLevel?: "light" | "moderate" | "heavy"; snowLevel?: "light" | "heavy"; wind?: boolean }
/** Cong thuc 9: WPF = 1 - (D_mua*0.10 + D_tuyet*0.15 + D_san_xau*0.05). Cac yeu to cong don (mua + san xau = 0.85). */
/** Bac mua/tuyet/gio (dac ta 20/12). Token cu khong co bac: mua 0.10, tuyet 0.15. Cong don, san 0.80. */
export const RAIN_DELTA = { light: 0.03, moderate: 0.07, heavy: 0.12 } as const;
export const SNOW_DELTA = { light: 0.10, heavy: 0.15 } as const;
export const wpf = (w: WeatherFlags): number => Math.max(0.8, 1 - ((w.rainLevel ? RAIN_DELTA[w.rainLevel] : w.rain ? 0.1 : 0) + (w.snowLevel ? SNOW_DELTA[w.snowLevel] : w.snow ? 0.15 : 0) + (w.wind ? 0.05 : 0) + (w.badPitch ? 0.05 : 0)));
/** Bang tra nhanh cho tung yeu to don le (suy ra tu cong thuc tren, khong tu nhap tay). */
export const WPF: Record<PitchWeather, number> = {
  NORMAL: wpf({ rain: false, snow: false, badPitch: false }),
  RAIN: wpf({ rain: true, snow: false, badPitch: false }),
  SNOW: wpf({ rain: false, snow: true, badPitch: false }),
  BAD_PITCH: wpf({ rain: false, snow: false, badPitch: true }),
};

export type StyleMatchup = "pressing_vs_lowblock" | "possession_vs_counter" | "neutral";
/** He so goc cua cong thuc 8, tinh theo huong: ben ep/giu bong la "home", ben block thap/phan cong la "away" (xem styleMatchup de xoay theo doi that). */
export function tss(m: StyleMatchup): { home: number; away: number } {
  if (m === "pressing_vs_lowblock") return { home: 1.05, away: 0.95 };
  if (m === "possession_vs_counter") return { home: 0.95, away: 1.08 };
  return { home: 1, away: 1 };
}

export type StyleTag = "pressing" | "lowblock" | "possession" | "counter";
const fold = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
/** Rut nhan phong cach tu ghi chu phong cach CLB (clubs.style_note). Khong co ghi chu thi tra null (thieu du lieu). */
export function styleTags(note: string | null | undefined): StyleTag[] | null {
  if (!note || !note.trim()) return null;
  const t = fold(note), tags: StyleTag[] = [];
  if (/pressing|gegen/.test(t)) tags.push("pressing");
  if (/low block|block thap|tu thu|ha thap/.test(t)) tags.push("lowblock");
  if (/possession|positional|kiem soat/.test(t)) tags.push("possession");
  if (/phan cong|counter|chuyen trang thai/.test(t)) tags.push("counter");
  return tags;
}

export interface StyleResult { matchup: StyleMatchup; home: number; away: number; label: string }
/** Cong thuc 8 (TSS): High Pressing vs Low Block, Possession vs Counter Attack. Xoay he so theo ben nao ep / giu bong. */
export function styleMatchup(home: StyleTag[], away: StyleTag[]): StyleResult {
  const has = (t: StyleTag[], x: StyleTag) => t.includes(x);
  const orient = (m: StyleMatchup, aIsHome: boolean, label: string): StyleResult => {
    const f = tss(m);
    return { matchup: m, home: aIsHome ? f.home : f.away, away: aIsHome ? f.away : f.home, label };
  };
  const press = (t: StyleTag[]) => has(t, "pressing") && !has(t, "lowblock");
  const low = (t: StyleTag[]) => has(t, "lowblock") && !has(t, "pressing");
  if (press(home) && low(away)) return orient("pressing_vs_lowblock", true, "nha ep cao vs khach block thap");
  if (press(away) && low(home)) return orient("pressing_vs_lowblock", false, "khach ep cao vs nha block thap");
  const poss = (t: StyleTag[]) => has(t, "possession") && !has(t, "counter");
  const ctr = (t: StyleTag[]) => has(t, "counter") && !has(t, "possession");
  if (poss(home) && ctr(away)) return orient("possession_vs_counter", true, "nha kiem soat vs khach phan cong");
  if (poss(away) && ctr(home)) return orient("possession_vs_counter", false, "khach kiem soat vs nha phan cong");
  return orient("neutral", true, "khong tuong khac ro");
}

export interface MotivationInput {
  racingForTop: boolean;          // dua vo dich / ve C1 / top 8 league phase
  topRivalLost: boolean;          // doi thu canh tranh top "say chan": khong thang (thua hoac hoa) o tran gan nhat
  relegationBattle: boolean;      // dua tru hang / tranh bi loai khoi league phase
  bottomRivalWon: boolean;        // doi thu nhom duoi thang o tran gan nhat
  pointsGapToTarget: number;      // khoang cach diem tuyet doi toi moc muc tieu (vo dich, top 4, duong xuong hang)
  played?: number;                // so tran doi da da trong giai doan (mua giai / league phase). Bo trong = noi goi tu kiem dieu kien (GD4a), chi bat khi gap <= 3
  totalMatches?: number;          // tong so tran cua giai doan do
}

/** He so Cong thuc 6 va cac nguong. Khoi diem, chinh sau khi co du lieu that. */
export const MOTIVATION = {
  top: 1.15,                // +15% xG
  relegation: 1.2,          // +20% xG sinh tu
  nearGap: 3,               // cach muc tieu <= 3 diem (1 tran thang): bat day du
  fadeSpan: 9,              // qua 3 diem thi giam dan tuyen tinh, het sau them 9 diem (tuc 12 diem)
  minPlayedShare: 0.25,     // mua giai phai da qua it nhat 25% so tran de bang xep hang co nghia
  minPlayedFloor: 4,        // va it nhat 4 tran (league phase cup chi co 8 tran)
} as const;

/** Mua giai du dieu kien: da da du so tran toi thieu va con it nhat 1 tran de co the doi diem. */
export function motivationSeasonEligible(played: number, totalMatches: number): boolean {
  if (!(totalMatches > 0) || played < 0 || played >= totalMatches) return false;
  return played >= Math.max(MOTIVATION.minPlayedFloor, Math.ceil(totalMatches * MOTIVATION.minPlayedShare));
}

/**
 * Trong so 0..1 theo khoang cach diem: <= 3 diem thi 1. Xa hon thi van tinh neu doi "dang can diem",
 * tuc la con voi toi (gap <= 3 diem x so tran con lai), va giam dan tuyen tinh theo gap. Het hy vong hoac het tran thi 0.
 */
export function motivationGapWeight(gap: number, played: number, totalMatches: number): number {
  const remaining = totalMatches - played;
  const g = Math.abs(gap);
  if (!Number.isFinite(g) || remaining <= 0) return 0;
  if (g <= MOTIVATION.nearGap) return 1;
  if (g > 3 * remaining) return 0;   // khong the voi toi nua: cuoc dua da an dinh
  return Math.max(0, 1 - (g - MOTIVATION.nearGap) / MOTIVATION.fadeSpan);
}

export interface MotivationResult { factor: number; weight: number; kind: "relegation" | "top" | null; reason: string }

export function motivationDetail(i: MotivationInput): MotivationResult {
  const none = (reason: string): MotivationResult => ({ factor: 1, weight: 0, kind: null, reason });
  const hasProgress = i.played !== undefined && i.totalMatches !== undefined;
  if (hasProgress && !motivationSeasonEligible(i.played as number, i.totalMatches as number)) return none("mua giai chua du dieu kien (so tran)");
  const w = hasProgress ? motivationGapWeight(i.pointsGapToTarget, i.played as number, i.totalMatches as number) : (Math.abs(i.pointsGapToTarget) <= MOTIVATION.nearGap ? 1 : 0);
  if (w <= 0) return none("khoang cach diem qua xa hoac het hy vong");
  const kind = i.relegationBattle && i.bottomRivalWon ? "relegation" : i.racingForTop && i.topRivalLost ? "top" : null;
  if (!kind) return none("chua co doi thu say chan / thang");
  const base = kind === "relegation" ? MOTIVATION.relegation : MOTIVATION.top;
  const factor = Math.round((1 + (base - 1) * w) * 1000) / 1000;
  return { factor, weight: w, kind, reason: kind === "relegation" ? "doi thu nhom duoi thang" : "doi thu canh tranh say chan" };
}

/** 1.15 dua top (doi thu say chan), 1.20 dua tru hang (doi thu nhom duoi thang). Gap <= 3 diem: day du; xa hon: giam dan neu van con voi toi. */
export function motivationFactor(i: MotivationInput): number { return motivationDetail(i).factor; }

/** D6: doi HLV trong 3 tran gan nhat thi bien an toan +-10% vao Fair Line. */
export function coachChangeActive(matchesSinceAppointment: number): boolean {
  return matchesSinceAppointment < 3;
}
export const COACH_CHANGE_SAFETY_MARGIN = 0.1;
