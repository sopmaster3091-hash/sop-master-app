// Nap so vong dau tu football-data.org vao fixture_rounds. Lich vong co dinh ca mua nen moi giai chi tai khi bang con trong.
import { ClubMatcher } from "../clubMatch.ts";
import { FootballData } from "../providers/footballData.ts";
import type { LeagueCode } from "../providers/types.ts";
import type { Repo, RoundRow } from "../repo.ts";

export const ROUND_LEAGUES: LeagueCode[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "C1"];

export async function syncRounds(repo: Repo, source: Pick<FootballData, "fixturesForSeason">, season: string): Promise<Record<string, number | string>> {
  const out: Record<string, number | string> = {};
  if (!repo.fixtureRounds || !repo.upsertRounds) return out;
  const matcher = new ClubMatcher(await repo.loadClubs(), await repo.loadAliases());
  for (const league of ROUND_LEAGUES) {
    try {
      if ((await repo.fixtureRounds(league, season)).length) continue;
      const rows: RoundRow[] = [];
      for (const f of await source.fixturesForSeason(league, season)) {
        const h = matcher.match(f.homeName, league), a = matcher.match(f.awayName, league);
        if (h && a && f.matchday) rows.push({ league_code: league, season, home_club_id: h, away_club_id: a, matchday: f.matchday });
      }
      await repo.upsertRounds(rows);
      out[league] = rows.length;
    } catch (e) { out[league] = String(e); }   // loi mot giai khong chan GD1
  }
  return out;
}
