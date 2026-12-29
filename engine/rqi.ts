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

export type AbsentPosition = "GK" | "CB" | "CM" | "ST" | "FB" | "OTHER";
/** Ma tran suy giam khi vang chu luc: GK -9.5%, CB -11%, CM -13.5%, ST -15%, Fullback -6% (ma tran muc 6.2 thu theo ti le, tran 20% -> 15%; chu he thong chot). */
export const ABSENCE_DEGRADATION: Record<AbsentPosition, number> = {
  GK: 0.095, CB: 0.11, CM: 0.135, ST: 0.15, FB: 0.06, OTHER: 0.05,
};

/** Impact_RQI_Penalty moi cau thu vang: am, gioi han -0.05 den -0.15. */
export function impactPenalty(position: AbsentPosition): number {
  return -Math.min(0.15, Math.max(0.05, ABSENCE_DEGRADATION[position]));
}

/** Tong penalty cua cac cau thu vang (khong gioi han tong; noi goi quyet dinh). */
export function rqiImpact(absences: AbsentPosition[]): number {
  return absences.reduce((s, p) => s + impactPenalty(p), 0);
}
