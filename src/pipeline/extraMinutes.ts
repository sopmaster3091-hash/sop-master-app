// Phut NGOAI nhat ky chinh (doi U, doi du bi, doi tuyen, giao huu, giai chua cao). Luu bang rieng player_extra_minutes
// de khong lam sai so tran / doi hinh chu luc; chi cong vao do met.
export type ExtraKind = "youth" | "intl_competitive" | "intl_friendly" | "domestic_league" | "european_cup" | "national_cup" | "league_cup";

const NATIONAL = /world cup|\beuro\b|european championship|nations league|qualification|africa cup|copa am[eé]rica|asian cup|gold cup/i;

export function kindOfExtra(m: { teamId: number; teamName: string; leagueName: string }, clubTeamId: number, nationalTeamId: number | null): ExtraKind {
  const friendly = /friendl/i.test(m.leagueName);
  if (m.teamId !== clubTeamId && /\bU-?\d{2}\b|\bII\b|\sB$|youth|reserve|castilla|primavera/i.test(m.teamName)) return "youth";
  if (friendly) return "intl_friendly";   // giao huu CLB lan doi tuyen
  if (m.teamId === nationalTeamId || (m.teamId !== clubTeamId && NATIONAL.test(m.leagueName) && !/club|champions|europa|conference/i.test(m.leagueName))) return "intl_competitive";
  if (/champions league|europa league|conference league|uefa super cup/i.test(m.leagueName)) return "european_cup";
  if (/efl cup|league cup|carabao/i.test(m.leagueName)) return "league_cup";
  if (/cup|copa|coppa|pokal|coupe|shield|supercopa|supercoppa/i.test(m.leagueName)) return "national_cup";
  return "domestic_league";
}

/** "Max Dowman" va "M. Dowman" -> "m dowman". */
export function nameKey(name: string): string {
  const p = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean);
  return p.length > 1 ? `${p[0][0]} ${p[p.length - 1]}` : p[0] ?? "";
}
