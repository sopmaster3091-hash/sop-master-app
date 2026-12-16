// Tìm id trận ở API-Football cho một trận trong baseline_scans, và lấy kèo theo lô (1 lượt cho cả giải trong ngày).
import { ClubMatcher } from "../clubMatch.ts";
import { toFixtureRow } from "../repo.ts";
import type { BaselineRow, FixtureRow, Repo } from "../repo.ts";
import type { BookOdds, FixtureProvider, LeagueCode, OddsProvider } from "../providers/types.ts";
import type { ApiBudget } from "./apiBudget.ts";

/** match_id = YYYYMMDD_MAGIAI_homeClubId_awayClubId; club_id là slug nên không chứa dấu gạch dưới. */
export function clubIdsFromMatchId(matchId: string, league: string): { home: string; away: string } | null {
  const prefix = matchId.slice(0, 9) + league + "_";
  if (!matchId.startsWith(prefix)) return null;
  const parts = matchId.slice(prefix.length).split("_");
  return parts.length === 2 && parts[0] && parts[1] ? { home: parts[0], away: parts[1] } : null;
}

export class OutOfBudget extends Error { constructor() { super("het han muc API-Football trong ngay"); } }

export class FixtureLocator {
  private fetchedDays = new Set<string>();
  private oddsCache = new Map<string, Map<string, BookOdds[]>>();
  private repo: Repo; private odds: OddsProvider & FixtureProvider; private matcher: ClubMatcher; private season: string; private budget: ApiBudget;
  constructor(repo: Repo, odds: OddsProvider & FixtureProvider, matcher: ClubMatcher, season: string, budget: ApiBudget) {
    this.repo = repo; this.odds = odds; this.matcher = matcher; this.season = season; this.budget = budget;
  }

  /** id trận ở API-Football; undefined nếu không tìm thấy. Ném OutOfBudget khi hết hạn mức. */
  async locate(b: BaselineRow): Promise<FixtureRow | undefined> {
    const ids = clubIdsFromMatchId(b.match_id, b.league_code);
    if (!ids) return undefined;
    const ko = new Date(b.kickoff_time_gmt7);
    const league = b.league_code as LeagueCode;
    const find = async () => (await this.repo.providerFixtures(league, this.season,
      new Date(ko.getTime() - 12 * 3600000).toISOString(), new Date(ko.getTime() + 12 * 3600000).toISOString(), this.odds.name))
      .find((f) => f.home_club_id === ids.home && f.away_club_id === ids.away);
    let fx = await find();
    const day = ko.toISOString().slice(0, 10), key = `${league}|${day}`;
    if (!fx && !this.fetchedDays.has(key)) {
      if (this.budget.left() < 1) throw new OutOfBudget();
      this.fetchedDays.add(key);
      const list = await this.odds.fixturesOnDate(league, this.season, day);
      await this.repo.upsertFixtures(list.map((f) => toFixtureRow(f, this.matcher.match(f.homeName, league), this.matcher.match(f.awayName, league))));
      fx = await find();
    }
    return fx;
  }

  /** Lam moi lich + ket qua mot giai trong mot ngay UTC (1 luot). Moi (giai, ngay) chi hoi mot lan moi lan chay; het han muc thi bo qua. */
  async refreshDay(league: LeagueCode, day: string): Promise<void> {
    const key = `${league}|${day}`;
    if (this.fetchedDays.has(key) || this.budget.left() < 1) return;
    this.fetchedDays.add(key);
    const list = await this.odds.fixturesOnDate(league, this.season, day);
    await this.repo.upsertFixtures(list.map((f) => toFixtureRow(f, this.matcher.match(f.homeName, league), this.matcher.match(f.awayName, league))));
  }

  /** Kèo của một trận: lấy theo lô (giải + ngày UTC), thiếu thì hỏi riêng trận đó. null = nguồn chưa có kèo. */
  async oddsFor(b: BaselineRow, providerFixtureId: string): Promise<BookOdds[] | null> {
    const league = b.league_code as LeagueCode;
    const day = new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10), key = `${league}|${day}`;
    if (!this.oddsCache.has(key)) {
      if (this.budget.left() < 1) throw new OutOfBudget();
      this.oddsCache.set(key, await this.odds.oddsForLeagueDate(league, this.season, day));
    }
    const hit = this.oddsCache.get(key)!.get(providerFixtureId);
    if (hit && hit.length) return hit;
    if (this.budget.left() < 1) throw new OutOfBudget();
    const one = await this.odds.oddsForFixture(providerFixtureId);
    return one.length ? one : null;
  }
}
