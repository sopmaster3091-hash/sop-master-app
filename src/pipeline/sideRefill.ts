// Cao bu keo goc sau GD1: chi tran dang thieu goc. Loi nguon -> de trong, khong dien gia.
import { supabaseAuthHeaders } from "../keys.ts";
import { runSideMarkets } from "./sideMarkets.ts";
import { clubIdsFromMatchId } from "./tracking.ts";
import type { SideDb } from "./sideMarkets.ts";
import type { KqbdPage } from "../../extra/kqbdCorners.ts";
import type { Repo } from "../repo.ts";

type Quote = { line: number; a: number; b: number } | null;
export interface SideHave { match_id: string; corner_handicap_line?: number | null; corner_ou_line?: number | null }
export const SIDE_LABELS = { corner_handicap_line: "chap goc", corner_ou_line: "tai/xiu goc" } as const;
type SideCol = keyof typeof SIDE_LABELS;
export const missingSide = (row: SideHave | undefined): SideCol[] => (Object.keys(SIDE_LABELS) as SideCol[]).filter((c) => row?.[c] === null || row?.[c] === undefined);

export async function loadSideHave(url: string, key: string, ids: string[], f: typeof fetch = fetch.bind(globalThis)): Promise<Map<string, SideHave>> {
  if (!ids.length) return new Map();
  const q = new URLSearchParams({ select: ["match_id", ...Object.keys(SIDE_LABELS)].join(","), match_id: `in.(${ids.map((x) => `"${x}"`).join(",")})` });
  const r = await f(`${url.replace(/\/$/, "")}/rest/v1/match_side_markets?${q}`, { headers: supabaseAuthHeaders(key) });
  if (!r.ok) throw new Error(`doc match_side_markets: ${r.status} ${(await r.text()).slice(0, 300)}`);
  return new Map(((await r.json()) as SideHave[]).map((x) => [x.match_id, x]));
}

export interface SideRefillDeps { repo: Repo; db: SideDb; now: Date; toMs: number; have: Map<string, SideHave>; fetchRows?: () => Promise<KqbdPage> }

export async function refillSide(d: SideRefillDeps): Promise<{ corners: number; notes: string[] }> {
  const iso = (ms: number) => new Date(ms).toISOString().replace("Z", "+00:00");
  const noCorner = (await d.repo.baselinesSince(iso(d.now.getTime()), iso(d.toMs))).filter((b) => missingSide(d.have.get(b.match_id)).length);
  if (!noCorner.length) return { corners: 0, notes: [] };
  // Dung lai runSideMarkets, chi dua vao nhung tran dang thieu goc.
  const only = Object.assign(Object.create(d.repo), { baselinesSince: async () => noCorner }) as Repo;
  const r = await runSideMarkets({ repo: only, db: d.db, now: d.now, fetchRows: d.fetchRows });
  return { corners: r.written, notes: [...(r.error ? [`goc: ${r.error}`] : []), ...r.skipped.map((s) => `goc ${s.match}: ${s.reason}`)] };
}

/** Bu goc con thieu (sau kqbd.mobi) bang phan hoi OddsPapi. Chi ghi loai dang thieu. */
export async function fillCornersApi(d: { repo: Repo; db: SideDb; now: Date; toMs: number; have: Map<string, SideHave>; prepare?: (leagues: string[]) => void;
  fetchCorners: (m: { league: string; home: string[]; away: string[] }) => Promise<{ main: Quote; hcp: Quote }> }): Promise<number> {
  const iso = (ms: number) => new Date(ms).toISOString().replace("Z", "+00:00");
  const need = (await d.repo.baselinesSince(iso(d.now.getTime()), iso(d.toMs))).filter((b) => missingSide(d.have.get(b.match_id)).length);
  if (!need.length) return 0;
  const clubs = new Map((await d.repo.loadClubs()).map((c) => [c.club_id, c.club_name]));
  const aliases = Object.entries(await d.repo.loadAliases());
  const namesOf = (id: string, own: string): string[] => [...new Set([own, clubs.get(id), ...aliases.filter(([, cid]) => cid === id).map(([a]) => a)].filter((x): x is string => !!x))];
  d.prepare?.(need.map((b) => String(b.league_code)));
  let n = 0;
  for (const b of need) {
    const ids = clubIdsFromMatchId(b.match_id, b.league_code);
    if (!ids) continue;
    const q = await d.fetchCorners({ league: b.league_code, home: namesOf(ids.home, b.home_team), away: namesOf(ids.away, b.away_team) });
    const miss = missingSide(d.have.get(b.match_id)), row: Record<string, unknown> = {};
    if (q.main && miss.includes("corner_ou_line")) Object.assign(row, { corner_ou_line: q.main.line, corner_odds_over: q.main.a, corner_odds_under: q.main.b });
    if (q.hcp && miss.includes("corner_handicap_line")) Object.assign(row, { corner_handicap_line: q.hcp.line, corner_odds_home: q.hcp.a, corner_odds_away: q.hcp.b });
    if (!Object.keys(row).length) continue;
    await d.db.upsertSide({ match_id: b.match_id, ...row });
    n++;
  }
  return n;
}
