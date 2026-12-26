// football-data.co.uk: CSV ket qua tung tran cua 5 giai VDQG, co trong tai (Referee), pham loi (HF/AF), the vang (HY/AY), the do (HR/AR).
// Chi co SAU tran. Dung de tinh trung binh the cua trong tai va trung binh pham loi cua tung doi cho CT10 (CCRI).
import type { LeagueCode } from "./types.ts";

export const FD_CSV_CODE: Partial<Record<LeagueCode, string>> = { EPL: "E0", LALIGA: "SP1", SERIE_A: "I1", BUNDESLIGA: "D1", LIGUE_1: "F1" };
const yy = (y: number): string => String(y % 100).padStart(2, "0");
/** season = nam bat dau mua ("2026" -> mua 2026/27 -> .../mmz4281/2627/E0.csv). null neu giai khong co. */
export function fdCsvUrl(league: LeagueCode, season: string): string | null {
  const code = FD_CSV_CODE[league], y = Number(season);
  return code && Number.isFinite(y) ? `https://www.football-data.co.uk/mmz4281/${yy(y)}${yy(y + 1)}/${code}.csv` : null;
}

export interface FdMatch { date: string; home: string; away: string; referee: string | null; hf: number | null; af: number | null; hy: number | null; ay: number | null; hr: number | null; ar: number | null }

/** CSV don gian co dau ngoac kep; bo BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = "", q = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((x) => x !== "")) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

/** dd/mm/yyyy hoac dd/mm/yy -> yyyy-mm-dd; null neu khong doc duoc. */
export function parseFdDate(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s.trim());
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}
const intOrNull = (s: string | undefined): number | null => (s !== undefined && /^\d+$/.test(s.trim()) ? Number(s) : null);

export function parseFdCsv(text: string): FdMatch[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const h = rows[0].map((x) => x.trim()), ix = (n: string) => h.indexOf(n);
  const [iD, iH, iA, iR] = [ix("Date"), ix("HomeTeam"), ix("AwayTeam"), ix("Referee")];
  if (iD < 0 || iH < 0 || iA < 0) return [];
  const col = (r: string[], n: string): number | null => { const i = ix(n); return i < 0 ? null : intOrNull(r[i]); };
  const out: FdMatch[] = [];
  for (const r of rows.slice(1)) {
    const date = parseFdDate(r[iD] ?? "");
    if (!date || !r[iH]?.trim() || !r[iA]?.trim()) continue;
    const ref = iR >= 0 ? (r[iR] ?? "").trim() : "";
    out.push({ date, home: r[iH].trim(), away: r[iA].trim(), referee: ref || null, hf: col(r, "HF"), af: col(r, "AF"), hy: col(r, "HY"), ay: col(r, "AY"), hr: col(r, "HR"), ar: col(r, "AR") });
  }
  return out;
}

const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
/** "M Oliver" ~ "Michael Oliver"; "Gil Manzano" ~ "J. Gil Manzano". Chu cai dau (1 ky tu) phai khop chu cai dau cua mot tu ben kia; cac tu day du cua ben ngan phai nam trong ben dai. */
export function sameReferee(a: string, b: string): boolean {
  const ta = fold(a).split(" ").filter(Boolean), tb = fold(b).split(" ").filter(Boolean);
  const core = (t: string[]) => t.filter((x) => x.length > 1), ini = (t: string[]) => t.filter((x) => x.length === 1);
  const ca = core(ta), cb = core(tb);
  if (!ca.length || !cb.length) return false;
  const [s, l] = ca.length <= cb.length ? [ca, cb] : [cb, ca];
  if (!s.every((x) => l.includes(x))) return false;
  // Chu cai dau (1 ky tu) phai khop ten rieng cua ben kia neu ben kia co ten rieng thua; neu khong thi chi so voi chu cai dau cua ben kia (neu co).
  const extraA = ca.filter((x) => !cb.includes(x)), extraB = cb.filter((x) => !ca.includes(x));
  const chk = (inis: string[], extraOther: string[], inisOther: string[]) => inis.every((x) => (extraOther.length ? extraOther.some((w) => w[0] === x) : inisOther.length === 0 || inisOther.includes(x)));
  return chk(ini(ta), extraB, ini(tb)) && chk(ini(tb), extraA, ini(ta));
}
