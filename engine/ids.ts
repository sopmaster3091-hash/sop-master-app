// Match_ID: YYYYMMDD_MaGiai_Home_Away, ngay = ngay duong lich GMT+7 cua gio da. Quyet dinh 15.1.
export const GMT7_OFFSET_MIN = 7 * 60;

export function dateGmt7(kickoffUtc: Date): string {
  const t = new Date(kickoffUtc.getTime() + GMT7_OFFSET_MIN * 60000);
  const y = t.getUTCFullYear();
  const m = String(t.getUTCMonth() + 1).padStart(2, "0");
  const d = String(t.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

/** Ngay bong da = ngay UTC cua gio da. Cac tran chau Au (11:30 den 21:00 UTC) cung roi vao mot ngay, nen Match_ID khong bi lech. */
export function dateUtc(kickoffUtc: Date): string {
  const y = kickoffUtc.getUTCFullYear();
  const m = String(kickoffUtc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kickoffUtc.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function matchId(kickoffUtc: Date, leagueCode: string, home: string, away: string): string {
  return `${dateUtc(kickoffUtc)}_${leagueCode}_${slug(home)}_${slug(away)}`;
}

export const MATCH_ID_RE = /^\d{8}_[A-Z0-9]+(?:_[A-Z0-9]+)*_[a-z0-9-]+_[a-z0-9-]+$/;

/** Match_ID tu club_id da chuan hoa (slug co san trong bang clubs). */
export function matchIdFromClubIds(kickoffUtc: Date, leagueCode: string, homeClubId: string, awayClubId: string): string {
  return `${dateUtc(kickoffUtc)}_${leagueCode}_${homeClubId}_${awayClubId}`;
}
