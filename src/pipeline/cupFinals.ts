// GD4b: ghi ti so chung cuoc (hiep phu / luan luu) cua tran cup chau Au vao fixtures_cache de xac dinh doi di tiep.
// Ti so tat toan keo (90 phut, GD4a) KHONG doi.
import { ClubMatcher } from "../clubMatch.ts";
import { toFixtureRow } from "../repo.ts";
import type { FixtureRow, Repo } from "../repo.ts";
import type { LeagueCode, NormFixture } from "../providers/types.ts";

export interface DaySource { fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]> }
const CUPS: LeagueCode[] = ["C1", "C2", "C3"];

export async function runCupFinals(d: { repo: Repo; sources: DaySource[]; now: Date; season: string }): Promise<{ saved: number; notes: string[] }> {
  const iso = (ms: number) => new Date(ms).toISOString().replace("Z", "+00:00");
  const rows = (await d.repo.baselinesSince(iso(d.now.getTime() - 72 * 3600000), iso(d.now.getTime()))).filter((b) => CUPS.includes(b.league_code as LeagueCode));
  const notes: string[] = [];
  if (!rows.length) return { saved: 0, notes };
  const matcher = new ClubMatcher(await d.repo.loadClubs(), await d.repo.loadAliases());
  const days = [...new Set(rows.map((b) => `${b.league_code}|${new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10)}`))];
  let saved = 0;
  for (const key of days) {
    const [league, date] = key.split("|") as [LeagueCode, string];
    const known = await d.repo.finishedFixtures(league, d.season);
    const out = new Map<string, FixtureRow>();
    for (const src of d.sources) {
      try {
        for (const f of await src.fixturesOnDate(league, d.season, date)) {
          const h = matcher.match(f.homeName, league), a = matcher.match(f.awayName, league), pair = `${h}|${a}`;
          if (f.status !== "FT" || !h || !a) continue;
          const old = known.find((k) => k.home_club_id === h && k.away_club_id === a && k.kickoff_utc.slice(0, 10) === date);
          const row = toFixtureRow(f, h, a);
          if (old) row.kickoff_utc = old.kickoff_utc;   // cung gio da de SQL khong dem thanh hai tran
          const prev = out.get(pair);
          if (!prev || (row.pen_goals_home != null && prev.pen_goals_home == null)) out.set(pair, row);
        }
      } catch (e) { notes.push(`${league} ${date}: ${String(e)}`); }
    }
    for (const r of out.values()) if (r.decided_in === "PEN" && r.pen_goals_home == null) notes.push(`${league} ${date} ${r.home_name} - ${r.away_name}: nguon khong tra ti so luan luu`);
    if (out.size) { await d.repo.upsertFixtures([...out.values()]); saved += out.size; }
  }
  if (saved && !(await d.repo.refreshKnockoutTies(d.season))) notes.push("chua co ham SQL refresh_knockout_ties");
  return { saved, notes };
}
