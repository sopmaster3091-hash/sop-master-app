// Nguon du phong LiveScore: ham thuan de quyet dinh khi nao thay nguon va ghep xG.
import type { XgRow } from "../repo.ts";

const day = (d: string) => Date.parse(d + "T00:00:00Z") / 86400000;
/** Dong du phong: xg null khi LiveScore khong co xG; gf/ga = ban thang 90 phut. */
export interface BackupRow { team: string; date: string; opponent: string; xg: number | null; xga: number | null; gf: number | null; ga: number | null }
export const toBackupRow = (r: Record<string, unknown>): BackupRow => {
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return { team: String(r.team), date: String(r.match_date), opponent: String(r.opponent), xg: n(r.xg), xga: n(r.xga), gf: n(r.gf), ga: n(r.ga) };
};
export type Source = "chinh" | "livescore" | "ban_thang";
export interface Filled { team: string; date: string; opponent: string; source: Source }

/** Ghep theo TUNG TRAN, hai doi luon cung mot nguon:
 *  1) nguon chinh du ca hai doi -> nguon chinh; 2) khong thi LiveScore du ca hai -> LiveScore;
 *  3) khong thi lay ban thang ca hai; khong co ban thang thi bo tran.
 *  Doi ngoai danh sach (khong co dong rieng o nguon nao) thi chi can dong cua doi con lai. */
export function mergeXg(primary: XgRow[], backup: BackupRow[]): { rows: XgRow[]; filled: Filled[] } {
  const all = [...primary, ...backup];
  const tracked = new Set(all.map((r) => r.team));
  interface Match { teams: Set<string>; date: string; p: XgRow[]; b: BackupRow[] }
  const byTeam = new Map<string, Match[]>(), matches: Match[] = [];
  const find = (team: string, date: string) => (byTeam.get(team) ?? []).find((m) => Math.abs(day(m.date) - day(date)) <= 1);
  const add = (r: XgRow | BackupRow): Match => {
    const teams = tracked.has(r.opponent) ? [r.team, r.opponent] : [r.team];
    let m = teams.map((t) => find(t, r.date)).find(Boolean);
    if (!m) { m = { teams: new Set(), date: r.date, p: [], b: [] }; matches.push(m); }
    for (const t of teams) if (!m.teams.has(t)) { m.teams.add(t); byTeam.set(t, [...(byTeam.get(t) ?? []), m]); }
    return m;
  };
  for (const r of primary) add(r).p.push(r);
  for (const r of backup) add(r).b.push(r);
  const rows: XgRow[] = [], filled: Filled[] = [];
  for (const m of matches) {
    const teams = [...m.teams];
    const pick = <T extends { team: string }>(list: T[], ok: (x: T) => boolean): T[] | null => {
      const got = teams.map((t) => list.find((x) => x.team === t && ok(x)));
      return got.every(Boolean) ? (got as T[]) : null;
    };
    const p = pick(m.p, () => true);
    if (p) { rows.push(...p); continue; }
    if (!m.b.length) { rows.push(...m.p); continue; }   // LiveScore khong co tran nay (vd tran cu): giu nguyen so nguon chinh
    const ls = pick(m.b, (x) => x.xg !== null && x.xga !== null);
    const goals = ls ? null : pick(m.b, (x) => x.gf !== null && x.ga !== null);
    for (const x of ls ?? goals ?? []) {
      rows.push({ team: x.team, date: x.date, opponent: x.opponent, xg: ls ? x.xg! : x.gf!, xga: ls ? x.xga! : x.ga!, spXg: null, spXga: null });
      filled.push({ team: x.team, date: x.date, opponent: x.opponent, source: ls ? "livescore" : "ban_thang" });
    }
  }
  return { rows: rows.sort((a, b) => b.date.localeCompare(a.date) || a.team.localeCompare(b.team)), filled };
}
/** Ten HLV tu trang Squad: dong "Coach", ten, (nuoc), [ten HLV thu hai, (nuoc)], "Goalkeepers". Dong HLV ghi "A / B". Khong dung mau thi null. */
export function coachFromSquadHtml(html: string): string | null {
  const lines = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, "\n").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&")
    .split("\n").map((l) => l.trim()).filter(Boolean);
  const isName = (x: string) => /^\p{L}[\p{L} .'-]{2,60}$/u.test(x) && x !== "Coach";
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== "Coach") continue;
    const end = lines.slice(i + 1, i + 9).indexOf("Goalkeepers");
    if (end < 1) continue;
    // Moi HLV la mot cap (ten, nuoc) hoac chi co ten; bo dong "Coach" lap lai.
    const block = lines.slice(i + 1, i + 1 + end).filter((x) => x !== "Coach");
    const names = (block.length <= 2 ? block.slice(0, 1) : block.filter((_, k) => k % 2 === 0)).filter(isName);
    if (names.length === 1 || names.length === 2) return names.join(" / ");
  }
  return null;
}
export const slugOf = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
