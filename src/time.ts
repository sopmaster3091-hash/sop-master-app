export const isYyyymmdd = (s: string): boolean => /^\d{8}$/.test(s);

// ---------------- Ngay bong da theo UTC (quyet dinh moi: thay GMT+7) ----------------
/** Ngay bong da hom nay, dang YYYYMMDD, theo UTC. */
export function todayUtc(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}
export function utcDateDashed(utc: Date): string {
  const d = todayUtc(utc);
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}
/** Mua giai theo UTC (thang 7 tro di la nam do). */
export function seasonStartYearUtc(now: Date): string {
  return String(now.getUTCMonth() + 1 >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
}

// ---------------- Cua so van hanh = CA NGAY UTC ----------------
// Quet, luu, hien thi deu theo ngay UTC (trung voi ngay trong Match_ID). Gio Viet Nam CHI de hien thi gio da tren giao dien.
export const GD1_HOUR_UTC = 23;   // GD1 chay 23:00 UTC (06:00 GMT+7) va quet ngay UTC ke tiep
/** Cua so quet GD1: [00:00Z, 24:00Z) cua ngay UTC. Tu 23:00Z tro di la ngay UTC ke tiep (GD1 chay luc 23:00Z cho ngay mai). */
export function scanWindowUtc(now: Date): { fromMs: number; toMs: number } {
  const DAY = 86_400_000;
  let day0 = Math.floor(now.getTime() / DAY) * DAY;
  if (now.getUTCHours() >= GD1_HOUR_UTC) day0 += DAY;
  return { fromMs: day0, toMs: day0 + DAY };
}
/** Ngay bong da hien tai (YYYYMMDD, UTC): khoa de doc /api/matches?date=. Chi doi sang ngay moi khi qua 00:00 UTC. */
export function windowDayUtc(now: Date = new Date()): string { return todayUtc(now); }
