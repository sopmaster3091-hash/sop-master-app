// Nap bu nhat ky phut thi dau (player_minutes_log) cho CT7 (RQI), CT11 (LFI), CT4 (loi pham). Nguon: SportAPI.
// Chi 8 giai; phut cup quoc gia va doi tuyen CHUA co. Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY, SPORTAPI_KEY, SO_NGAY (mac dinh 14), SEASON.
// Ton 1 luot moi ngay + 2 luot moi tran; het han muc thi dung, chay lai hom sau se lam tiep (tran da co thi bo qua).
import { SupabaseRepo } from "../src/repo.ts";
import { SportApi } from "../src/providers/sportApi.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { minuteRows } from "../src/pipeline/minutes.ts";
import { matchIdFromClubIds } from "../engine/index.ts";
import { seasonStartYearUtc } from "../src/time.ts";
import type { LeagueCode } from "../src/providers/types.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY || !e.SPORTAPI_KEY) throw new Error("thieu SUPABASE_URL, SUPABASE_SERVICE_KEY hoac SPORTAPI_KEY");
const LEAGUES: LeagueCode[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "C1", "C2", "C3"];
const now = new Date(), season = e.SEASON || seasonStartYearUtc(now), days = Number(e.SO_NGAY) || 14;
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const api = new SportApi(e.SPORTAPI_KEY);
const clubs = await repo.loadClubs();
const matcher = new ClubMatcher(clubs, await repo.loadAliases());
let written = 0, matches = 0;
try {
  for (let i = 1; i <= days; i++) {
    const day = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
    for (const league of LEAGUES) {
      for (const f of await api.fixturesOnDate(league, season, day)) {
        const home = matcher.match(f.homeName, league), away = matcher.match(f.awayName, league);
        if (f.status !== "FT" || !home || !away) continue;
        const match_id = matchIdFromClubIds(new Date(f.kickoffUtc), league, home, away);
        if ((await repo.minutesSince([home, away], day)).some((r) => r.match_ref === match_id)) continue;   // da co: khong ton luot
        const [det] = await api.fixtureDetails([f.providerFixtureId]);
        const rows = det ? minuteRows({ match_id, league_code: league, kickoff_time_gmt7: f.kickoffUtc } as never, det, undefined, api.name) : [];
        if (rows.length) { await repo.upsertMinutes(rows); written += rows.length; matches++; }
      }
    }
    console.log(`${day}: cong don ${matches} tran, ${written} dong`);
  }
} catch (x) { console.log("Dung som: " + (x instanceof Error ? x.message : x)); }
console.log(`Xong: ${matches} tran, ${written} dong phut thi dau`);
