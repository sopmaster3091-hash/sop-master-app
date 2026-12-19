// GD4a phan 2: the, goc, thay nguoi, phut thi dau. Chay sau khi da ghi ty so; thieu thi lan sau lam tiep.
import { ClubMatcher } from "../clubMatch.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureDetail, LeagueCode, NormFixture } from "../providers/types.ts";
import type { Repo } from "../repo.ts";

export interface StatsSource {
  fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]>;
  fixtureDetails(ids: string[]): Promise<FixtureDetail[]>;
  cornersFor?(f: NormFixture): Promise<{ home: number; away: number } | null>;
}
export const STATS_PER_RUN = 3;
export const STATS_STAGE = "G4A_STATS";
export const STATS_RETRY_MIN = 60;   // tran nguon chua co the/goc: hoi lai sau 60 phut, khong moi 15 phut

export function statsOf(d: FixtureDetail, corners: { home: number; away: number } | null) {
  const ev = d.events ?? [];
  return {
    cards: ev.filter((e) => e.type === "card").map((e) => ({ minute: e.minute, team: e.teamName, player: e.playerName, card: e.detail })),
    substitutions: ev.filter((e) => e.type === "subst").map((e) => ({ minute: e.minute, team: e.teamName, player: e.playerName, detail: e.detail })),
    minutes: (d.players ?? []).filter((p) => p.minutes > 0).map((p) => ({ team: p.teamName, player: p.name, minutes: p.minutes, started: p.started })),
    corners,   // null = nguon khong co
  };
}

export async function runStats4a(d: { repo: Repo; source: StatsSource; now: Date; season: string; limit?: number }): Promise<{ filled: number; missing: number }> {
  const at = (h: number) => new Date(d.now.getTime() - h * 3600_000).toISOString().replace("Z", "+00:00");
  const base = await d.repo.baselinesSince(at(48), at(1.75));
  const audits = new Map((await d.repo.auditsFor(base.map((b) => b.match_id))).map((a) => [a.match_id, a]));
  const verified = base.filter((b) => { const a = audits.get(b.match_id); return a?.audit_verified && !(a.audit_payload as { g4a?: unknown } | null)?.g4a; });
  const rep = { filled: 0, missing: 0 };
  if (!verified.length) return rep;
  // Tran vua thieu du lieu thi nghi MIN phut: tranh moi 15 phut goi lai nguon cho cung cac tran do (va tran phia sau khong bi bo doi).
  const st = await d.repo.scanStatus(verified.map((b) => b.match_id), [STATS_STAGE]);
  const todo = verified.filter((b) => !st.some((s) => s.match_id === b.match_id && s.done_at !== null && d.now.getTime() - new Date(s.done_at).getTime() < STATS_RETRY_MIN * 60000));
  if (!todo.length) return rep;
  const miss = (id: string) => d.repo.logScans([{ match_id: id, stage: STATS_STAGE, ok: false, note: "nguon chua co the/goc/thay nguoi" }]);
  let tries = 0;
  const matcher = new ClubMatcher(await d.repo.loadClubs(), await d.repo.loadAliases());
  for (const b of todo) {
    if (tries >= (d.limit ?? STATS_PER_RUN)) break;   // dem ca lan that bai: khong goi nguon vo han
    tries++;
    const league = b.league_code as LeagueCode;
    try {
      const day = await d.source.fixturesOnDate(league, d.season, new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10));
      const fx = day.find((f) => { const h = matcher.match(f.homeName, league), a = matcher.match(f.awayName, league); return !!h && !!a && b.match_id.endsWith(`_${h}_${a}`); });
      const det = fx && (await d.source.fixtureDetails([fx.providerFixtureId]))[0];
      if (!fx || !det) { rep.missing++; await miss(b.match_id); continue; }
      let corners = null;
      try { corners = (await d.source.cornersFor?.(fx)) ?? null; } catch (e) { if (!(e instanceof ProviderError)) throw e; }
      const prev = audits.get(b.match_id)!.audit_payload as Record<string, unknown> | null;
      await d.repo.upsertAudits([{ match_id: b.match_id, audit_payload: { ...(prev ?? {}), g4a: statsOf(det, corners) } }]);
      rep.filled++;
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      rep.missing++;
      if (e.message.includes("429")) break;   // het han muc: khong ghi miss, lan sau thu lai ngay
      await miss(b.match_id);
    }
  }
  return rep;
}
