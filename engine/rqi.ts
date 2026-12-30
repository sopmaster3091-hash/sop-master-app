// RQI theo cong thuc GOC cua Bo B (playbook v3, muc 4.1 va 6.2). Quyet dinh 14.2: giu hai ban, ten rieng.

export type Fit = "natural" | "alt_position" | "out_of_position";
/** He so vi tri cua du bi (quyet dinh 14.2, de xuat, chinh sau 100 tran). */
export const FIT_FACTOR: Record<Fit, number> = { natural: 1.0, alt_position: 0.9, out_of_position: 0.75 };

export interface Missing {
  starterRating: number;  // diem cau thu chu luc vang
  backupRating: number;   // diem du bi thay the
  fit: Fit;
}

/**
 * RQI_pct (muc 4.1):
 *   (Tong diem 11 chu luc - Tong_k(Diem chu luc vang_k - Diem du bi_k)) / Tong diem 11 chu luc * 100
 * Diem du bi duoc nhan he so vi tri. Duoi 80 hoac gay truc doc thi E-09.
 */
export function rqiPct(startersRatings: number[], missing: Missing[]): number {
  const total = startersRatings.reduce((s, x) => s + x, 0);
  if (total <= 0) throw new Error("tong diem chu luc phai > 0");
  const drop = missing.reduce((s, m) => s + (m.starterRating - m.backupRating * FIT_FACTOR[m.fit]), 0);
  return ((total - drop) / total) * 100;
}

export const RQI_E09 = 80;
export const rqiFlag = (pct: number): boolean => pct < RQI_E09;

// ---------------- RQI_impact (muc 6.2) ----------------
export type Role = "core" | "wing" | "other";
/** w_i: Core_Axis = 0.15, Wing = 0.08 (theo tai lieu). Vi tri con lai khong co trong tai lieu: GIA DINH 0.05. */
export const W_ROLE: Record<Role, number> = { core: 0.15, wing: 0.08, other: 0.05 };

export interface StarterRating { rating: number; role: Role }

/** RQI_Match = Tong_i(w_i * Rating_i) - Tong_j(DeltaValue_j). */
export function rqiMatch(starters: StarterRating[], deltaValues: number[]): number {
  return starters.reduce((s, p) => s + W_ROLE[p.role] * p.rating, 0) - deltaValues.reduce((s, d) => s + d, 0);
}

export type AbsentPosition = "GK" | "CB" | "FB" | "CM" | "W" | "ST" | "OTHER";
export const COEF_POSITIONS = ["GK", "CB", "FB", "CM", "W", "ST"] as const;
export type CoefPosition = (typeof COEF_POSITIONS)[number];
/** att = giam xG doi vang nguoi; def = tang xG doi thu. */
export interface AbsenceCoefs { att: Record<CoefPosition, number>; def: Record<CoefPosition, number> }
/** Diem xuat phat (chu he thong duyet 29/12/2026). La so can nhac, chua duoc chung minh; tu hoc se chinh dan. */
export const DEFAULT_COEFS: AbsenceCoefs = {
  att: { GK: 0, CB: 0, FB: 0, CM: 0.05, W: 0.10, ST: 0.08 },
  def: { GK: 0.05, CB: 0.05, FB: 0.02, CM: 0.03, W: 0, ST: 0 },
};
export const COEF_MAX = 0.15;

/** He so nhan xG: att ap vao doi vang nguoi (san 0.7), def ap vao doi thu (tran 1.3). */
export function absenceImpact(absences: AbsentPosition[], coefs: AbsenceCoefs = DEFAULT_COEFS): { att: number; def: number } {
  const sum = (t: Record<CoefPosition, number>) => absences.reduce((s, p) => s + (p === "OTHER" ? 0 : t[p]), 0);
  return { att: Math.max(0.7, 1 - sum(coefs.att)), def: Math.min(1.3, 1 + sum(coefs.def)) };
}
