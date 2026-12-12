// H2H theo cap CLB: lan dau lay tu nguon (5 tran), sau do doc tu CSDL va tu cong them ket qua moi o GD4b.
import type { H2HItem } from "../providers/types.ts";
import type { BaselineRow, Repo } from "../repo.ts";

export const H2H_KEEP = 5;
export interface H2HRecord { items: H2HItem[]; source: string }

/** Hai ma CLB cuoi cua match_id (ma CLB chi gom chu thuong, so va dau gach noi). */
export function clubIdsOf(matchId: string): [string, string] { const s = String(matchId).split("_"); return [s[s.length - 2], s[s.length - 1]]; }
/** Khoa cap, khong phan biet san nha/san khach. */
export const h2hKey = (matchId: string): string => clubIdsOf(matchId).slice().sort().join("|");
/** Da duoc seed tu nguon (khong can goi nguon nua). */
export const isSeeded = (r: H2HRecord | null | undefined): boolean => !!r && r.source.includes("api");

/** Gop danh sach, bo trung theo ngay (mot cap khong da hai tran trong cung ngay), moi nhat truoc, toi da 5. Danh sach dau thang khi trung. */
export function mergeH2H(...lists: H2HItem[][]): H2HItem[] {
  const seen = new Map<string, H2HItem>();
  for (const l of lists) for (const x of l) if (!seen.has(x.date)) seen.set(x.date, x);
  return [...seen.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, H2H_KEEP);
}

/** Da seed thi doc CSDL, khong goi nguon. Chua seed thi goi nguon dung mot lan roi luu. */
export async function h2hFor(repo: Repo, key: string, fetchApi: (() => Promise<H2HItem[]>) | null): Promise<{ items: H2HItem[]; fromDb: boolean; fromApi: boolean }> {
  const rec = await repo.getH2H(key);
  if (isSeeded(rec)) return { items: rec!.items, fromDb: true, fromApi: false };
  if (!fetchApi) return { items: rec?.items ?? [], fromDb: false, fromApi: false };
  const merged = mergeH2H(rec?.items ?? [], await fetchApi());
  await repo.saveH2H(key, merged, "api+results");
  return { items: merged, fromDb: false, fromApi: true };
}

/** GD4b: tran vua ket thuc thi cong vao lich su cua cap do. */
export async function recordResult(repo: Repo, b: BaselineRow, ftHome: number, ftAway: number): Promise<void> {
  const key = h2hKey(b.match_id);
  const rec = await repo.getH2H(key);
  const item: H2HItem = { date: new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10), home: b.home_team, away: b.away_team, score: `${ftHome}-${ftAway}`, competition: typeof b.league_name === "string" ? b.league_name : null };
  await repo.saveH2H(key, mergeH2H(rec?.items ?? [], [item]), rec?.source ?? "results");
}
