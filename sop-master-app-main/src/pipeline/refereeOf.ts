// CT10: ten trong tai cua tran sap da (loadCardRisk can ham nay), lay tu trang lineups LiveScore (1 request moi tran, cache theo tran).
// Chua co trong tai (hoac khong tim thay) thi tra null va CCRI de trong (D1), khong doan.
import { matchIdFromClubIds } from "../../engine/index.ts";
import { locateExtra } from "./h2h.ts";
import type { ClubResolver, H2HSupplement } from "./h2h.ts";
import type { RefereeOf } from "./cardRisk.ts";

export function makeRefereeOf(extra: H2HSupplement, season: string, resolve: ClubResolver): RefereeOf | null {
  if (!extra.referee) return null;
  const cache = new Map<string, string | null>();
  return async (homeId, awayId, league, kickoffUtc) => {
    const key = `${homeId}|${awayId}|${kickoffUtc}`;
    if (cache.has(key)) return cache.get(key)!;
    const row = { match_id: matchIdFromClubIds(new Date(kickoffUtc), league, homeId, awayId), kickoff_time_gmt7: kickoffUtc, league_code: league, home_team: homeId, away_team: awayId };
    const fx = await locateExtra(row, extra, season, resolve);
    const name = fx ? await extra.referee!(fx) : null;
    cache.set(key, name);
    return name;
  };
}
