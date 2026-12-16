// H2H theo cap CLB: lan dau gap cap do thi lay 5 tran tu SportAPI roi luu vao bang h2h_pairs; tu do ve sau GD1 chi doc CSDL, khong goi nguon nua.
// GD4b cong them ket qua moi khi tran ket thuc. Moi tran trong lich su ghi ro DOI NHA / DOI KHACH cua chinh tran do (home, away), nen cung mot cap
// nhung dao san van hien dung ai da choi san nha. Thieu thi de trong, khong dien thay (D1).
import { ProviderError } from "../providers/types.ts";
import type { H2HItem, LeagueCode, NormFixture } from "../providers/types.ts";
import { sameFixture } from "../providers/nameMatch.ts";
import type { BaselineRow, Repo } from "../repo.ts";

export const H2H_KEEP = 5;
export const H2H_YEARS = 3;
/** Chi hien cac tran trong 3 nam gan nhat; co bao nhieu ghi bay nhieu. */
export function recentH2H(items: H2HItem[], now = new Date()): H2HItem[] {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - H2H_YEARS);
  return items.filter((x) => x.date >= from.toISOString().slice(0, 10));
}

export interface H2HSource {
  fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]>;
  teamIdsFor(ids: string[]): Promise<Map<string, { home: number; away: number }>>;
  headToHead(homeTeamId: number, awayTeamId: number, last?: number): Promise<H2HItem[]>;
  quota(): { remaining: number | null; used: number };
}
export interface H2HReport { filled: number; missing: number; fromDb: number; fromApi: number; stoppedEarly: string | null }
export interface H2HRecord { items: H2HItem[]; source: string; updated_at?: string | null }
/** Cap chua co tran nao thi sau ngan nay ngay duoc hoi nguon lai. */
export const H2H_RETRY_DAYS = 30;

/** Hai ma CLB cuoi cua match_id (ma CLB chi gom chu thuong, so va dau gach noi). [doi nha, doi khach] */
export function clubIdsOf(matchId: string): [string, string] { const s = String(matchId).split("_"); return [s[s.length - 2], s[s.length - 1]]; }
/** Khoa cap: hai ma CLB xep ABC, noi bang "|". Mot cap mot dong, khong tach theo san; san nha/khach nam trong tung tran cua lich su. */
export const h2hKey = (matchId: string): string => clubIdsOf(matchId).slice().sort().join("|");
/** Da duoc seed tu nguon (khong can goi nguon nua). */
export const isSeeded = (r: H2HRecord | null | undefined): boolean =>
  !!r && r.source.includes("api") && (r.items.length > 0 || !r.updated_at || Date.now() - Date.parse(r.updated_at) < H2H_RETRY_DAYS * 86400_000);

/** Gop danh sach, bo trung: mot cap khong da hai tran cach nhau duoi 2 ngay (cac nguon co the lech 1 ngay do mui gio). Moi nhat truoc, toi da 5. Danh sach dau thang khi trung. */
export function mergeH2H(...lists: H2HItem[][]): H2HItem[] {
  const kept: H2HItem[] = [];
  for (const l of lists) for (const x of l) if (!kept.some((k) => Math.abs(Date.parse(k.date) - Date.parse(x.date)) <= 86400_000)) kept.push(x);
  return kept.sort((a, b) => b.date.localeCompare(a.date)).slice(0, H2H_KEEP);
}

/** Ghi h2h_history vao tung dong baseline. Cap da seed thi doc CSDL (0 luot goi); cap moi thi goi SportAPI dung mot lan roi luu. */
export async function fillH2H(rows: Record<string, unknown>[], src: H2HSource, season: string, repo: Repo, reserve = 20): Promise<H2HReport> {
  const rep: H2HReport = { filled: 0, missing: 0, fromDb: 0, fromApi: 0, stoppedEarly: null };
  for (const row of rows) {
    const key = h2hKey(String(row.match_id));
    const rec = await repo.getH2H(key);
    if (isSeeded(rec)) { row.h2h_history = recentH2H(rec!.items); if (recentH2H(rec!.items).length) rep.filled++; else rep.missing++; rep.fromDb++; continue; }
    if (rec?.items.length) row.h2h_history = recentH2H(rec.items);   // nguon loi van hien lich su dang co
    if (rep.stoppedEarly) { rep.missing++; continue; }
    try {
      const rem = src.quota().remaining;
      if (rem !== null && rem <= reserve) throw new ProviderError("sportapi", "rate", "sap het han muc SportAPI");
      const ko = String(row.kickoff_time_gmt7);
      const target = { homeName: String(row.home_team), awayName: String(row.away_team), kickoffUtc: ko };
      const hits = (await src.fixturesOnDate(row.league_code as LeagueCode, season, new Date(ko).toISOString().slice(0, 10))).filter((f) => sameFixture(f, target));
      if (hits.length !== 1) { rep.missing++; continue; }
      const ids = (await src.teamIdsFor([hits[0].providerFixtureId])).get(hits[0].providerFixtureId);
      if (!ids) { rep.missing++; continue; }
      const items = await src.headToHead(ids.home, ids.away, H2H_KEEP);
      const merged = recentH2H(mergeH2H(rec?.items ?? [], items));
      await repo.saveH2H(key, merged, "api+results");   // goi nguon thanh cong (ke ca cap chua tung gap nhau) thi khong goi lai
      rep.fromApi++;
      if (merged.length) { row.h2h_history = merged; rep.filled++; } else rep.missing++;
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      if (e.kind === "auth" || e.kind === "rate" || e.kind === "plan") { rep.stoppedEarly = e.message; }
      rep.missing++;
    }
  }
  return rep;
}

/** GD4b: tran vua ket thuc thi cong vao lich su cua cap do, ghi dung doi nha / doi khach cua tran nay. */
export async function recordResult(repo: Repo, b: BaselineRow, ftHome: number, ftAway: number): Promise<void> {
  const key = h2hKey(b.match_id);
  const rec = await repo.getH2H(key);
  const item: H2HItem = { date: new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10), home: b.home_team, away: b.away_team, score: `${ftHome}-${ftAway}`, competition: typeof b.league_name === "string" ? b.league_name : null };
  await repo.saveH2H(key, recentH2H(mergeH2H(rec?.items ?? [], [item])), rec?.source ?? "results");
}
