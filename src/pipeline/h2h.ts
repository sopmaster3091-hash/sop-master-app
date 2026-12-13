// GD1: dien lich su doi dau (h2h_history) cho the tran, lay tu SportAPI. Thieu thi de trong, khong dien thay (D1).
import { ProviderError } from "../providers/types.ts";
import type { H2HItem, LeagueCode, NormFixture } from "../providers/types.ts";
import { sameFixture } from "../providers/nameMatch.ts";

export interface H2HSource {
  fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]>;
  teamIdsFor(ids: string[]): Promise<Map<string, { home: number; away: number }>>;
  headToHead(homeTeamId: number, awayTeamId: number, last?: number): Promise<H2HItem[]>;
  quota(): { remaining: number | null; used: number };
}
export interface H2HReport { filled: number; missing: number; stoppedEarly: string | null }

/** Ghi h2h_history (mang {date, home, away, score, competition}) vao tung dong baseline. Moi ngay 1 luot lich + moi tran 1 luot H2H. */
export async function fillH2H(rows: Record<string, unknown>[], src: H2HSource, season: string, reserve = 20): Promise<H2HReport> {
  const rep: H2HReport = { filled: 0, missing: 0, stoppedEarly: null };
  for (const row of rows) {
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
      const items = await src.headToHead(ids.home, ids.away, 5);
      if (items.length) { row.h2h_history = items; rep.filled++; } else rep.missing++;
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      if (e.kind === "auth" || e.kind === "rate" || e.kind === "plan") { rep.stoppedEarly = e.message; }
      rep.missing++;
    }
  }
  return rep;
}
