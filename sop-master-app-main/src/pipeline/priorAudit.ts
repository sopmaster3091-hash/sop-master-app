// E-16: tran DA KET THUC (nguon bao FT, co ty so) ma GD4a chua ghi audit thi chan GD1 ngay moi.
import type { Repo } from "../repo.ts";
import { matchIdFromClubIds } from "../../engine/index.ts";
import type { LeagueCode } from "../providers/types.ts";

export async function checkPriorAudit(repo: Repo, season: string, now: Date): Promise<string[]> {
  const at = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString().replace("Z", "+00:00");
  const base = await repo.baselinesSince(at(48), at(2.5));
  const done = await repo.auditedMatchIds(base.map((b) => b.match_id));
  const open = new Set(base.filter((b) => !done.has(b.match_id)).map((b) => b.match_id));
  if (!open.size) return [];
  const late = new Set<string>();
  for (const league of new Set(base.filter((b) => open.has(b.match_id)).map((b) => b.league_code))) {
    for (const f of await repo.finishedFixtures(league, season)) {
      if (!f.home_club_id || !f.away_club_id || f.goals_home == null || f.goals_away == null) continue;
      const id = matchIdFromClubIds(new Date(f.kickoff_utc), league as LeagueCode, f.home_club_id, f.away_club_id);
      if (open.has(id)) late.add(id);
    }
  }
  return [...late];
}
