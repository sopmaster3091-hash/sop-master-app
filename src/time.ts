// Ngay theo gio Viet Nam (GMT+7), dang YYYYMMDD. Khong dung gio may chu.
export function todayGmt7(now: Date = new Date()): string {
  const t = new Date(now.getTime() + 7 * 3600 * 1000);
  const y = t.getUTCFullYear();
  const m = String(t.getUTCMonth() + 1).padStart(2, "0");
  const d = String(t.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export const isYyyymmdd = (s: string): boolean => /^\d{8}$/.test(s);

/** ISO co hau to +07:00 (vd 2026-12-06T03:30:00+07:00). */
export function toGmt7Iso(utc: Date): string {
  const t = new Date(utc.getTime() + 7 * 3600 * 1000);
  return t.toISOString().replace("Z", "").replace(/\.\d{3}$/, "") + "+07:00";
}

/** Ngay YYYY-MM-DD theo GMT+7. */
export function dateGmt7Dashed(utc: Date): string {
  const d = todayGmt7(utc);
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

/** Mua giai bat dau thang 7: thang 7 den 12 la nam do, thang 1 den 6 la nam truoc. */
export function seasonStartYear(now: Date): string {
  const t = new Date(now.getTime() + 7 * 3600 * 1000);
  const y = t.getUTCFullYear();
  return String(t.getUTCMonth() + 1 >= 7 ? y : y - 1);
}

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
