// Cao bu keo goc sau GD1: chi tran dang thieu goc. Loi nguon -> de trong, khong dien gia.
import { supabaseAuthHeaders } from "../keys.ts";
import { runSideMarkets } from "./sideMarkets.ts";
import type { SideDb } from "./sideMarkets.ts";
import type { KqbdPage } from "../../extra/kqbdCorners.ts";
import type { Repo } from "../repo.ts";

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
