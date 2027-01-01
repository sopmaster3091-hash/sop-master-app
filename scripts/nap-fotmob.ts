// Cao FotMob: (1) phut/diem/loi cac tran da xong SO_NGAY ngay qua (8 giai + cup quoc gia + sieu cup); (2) danh sach vang mat cac tran 48 gio toi.
// Tran da co dong tu nguon khac: chi dien them, khong chen trung. Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY, SO_NGAY (mac dinh 3).
import { SupabaseRepo } from "../src/repo.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { pagePropsOf } from "../src/providers/fotmobReferee.ts";
import { coachLabels, matchRows, matchUnavailable } from "../src/providers/fotmobPlayers.ts";
import { FOTMOB_LEAGUES } from "../src/pipeline/xgMatches.ts";
import { matchIdFromClubIds } from "../engine/index.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const matcher = new ClubMatcher(await repo.loadClubs(), await repo.loadAliases());
const CUPS: Record<string, string> = { FAC: "132", EFLC: "133", CDR: "138", COPPA: "141", DFB: "209", CDF: "134",
  // Sieu cup: Anh, Tay Ban Nha, Y, Duc, Phap, chau Au.
  ENGSC: "247", ESPSC: "139", ITASC: "222", GERSC: "8924", FRASC: "207", UEFASC: "74" };
const kindOf = (l: string) => (/^C[123]$/.test(l) || l === "UEFASC" ? "european_cup" : l === "EFLC" ? "league_cup" : l in CUPS ? "national_cup" : "domestic_league");

const page = async (url: string): Promise<any> => {
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    return r.ok ? pagePropsOf(await r.text()) : null;
  } catch { return null; }
};

const now = Date.now(), from = now - (Number(e.SO_NGAY) || 3) * 86400000;
let done = 0, failed = 0, outs = 0;
for (const [league, id] of Object.entries({ ...FOTMOB_LEAGUES, ...CUPS })) {
  const props = await page(`https://www.fotmob.com/leagues/${id}/overview/league`);
  for (const m of props?.fixtures?.allMatches ?? props?.matches?.allMatches ?? []) {
    const ko = Date.parse(m?.status?.utcTime), finished = !!m?.status?.finished;
    const past = finished && ko >= from, soon = !finished && ko > now && ko < now + 48 * 3600000 && !(league in CUPS);
    if (m?.status?.cancelled || !(past || soon)) continue;
    const home = matcher.match(m.home.longName || m.home.name), away = matcher.match(m.away.longName || m.away.name);
    if (!home && !away) continue;
    const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const ref = matchIdFromClubIds(new Date(ko), league, home ?? slug(m.home.name), away ?? slug(m.away.name));
    const date = new Date(ko).toISOString().slice(0, 10), club = { home, away };
    const have = past ? (await repo.minutesSince([home, away].filter((x): x is string => !!x), date)).filter((r) => r.match_ref === ref) : [];
    if (have.length && have.every((r) => r.source === "fotmob" || (r.rating !== null && r.errors_leading_to_shot != null))) continue;
    // Dung /match/<id>: duong dan slug cua FotMob co the mo nham tran khac cua cung cap doi.
    const p = await page(`https://www.fotmob.com/match/${m.id}`);
    if (String(p?.general?.matchId) !== String(m.id)) { failed++; continue; }
    const unavailable = matchUnavailable(p).flatMap(({ side, ...u }) => (club[side] ? [{ ...u, club_id: club[side], match_id: ref, match_date: date }] : []));
    await repo.upsertUnavailability(unavailable);
    outs += unavailable.length;
    if (!past) continue;
    await repo.upsertCoach(coachLabels(p).flatMap(({ side, ...c }) => (club[side] ? [{ ...c, club_id: club[side], match_id: ref, match_date: date }] : [])));
    const rows = matchRows(p).flatMap(({ side, ...r }) => (club[side] ? [{ ...r, club_id: club[side]! }] : []));
    if (have.some((r) => r.source !== "fotmob")) {
      const byKey = new Map(rows.map((r) => [`${r.club_id}|${r.player_id}`, r]));
      await repo.upsertMinutes(have.flatMap((h) => {
        const r = byKey.get(`${h.club_id}|${h.player_id}`);
        return r ? [{ ...h, rating: h.rating ?? r.rating, fouls: h.fouls ?? r.fouls, errors_leading_to_shot: r.errors_leading_to_shot, errors_leading_to_goal: r.errors_leading_to_goal }] : [];
      }));
    } else await repo.upsertMinutes(rows.map((r) => ({ ...r, match_ref: ref, match_date: date, competition_kind: kindOf(league), source: "fotmob" })));
    if (rows.length) done++; else failed++;
  }
}
console.log(`Xong: ${done} tran co phut thi dau, ${outs} luot vang mat, ${failed} tran khong doc duoc`);
if (failed && !done && !outs) process.exit(1);
