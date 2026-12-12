// GD1: dong bo lich/ket qua, tinh xac suat Poisson theo ban thang, ghi baseline_scans. Moi so deu co nguon (D1).
import { ClubMatcher } from "../clubMatch.ts";
import type { ClubRef } from "../clubMatch.ts";
import { matchIdFromClubIds } from "../../engine/index.ts";
import type { FixtureProvider, LeagueCode } from "../providers/types.ts";
import { fetchFixtures, flushUsage } from "./providers.ts";
import { toFixtureRow } from "../repo.ts";
import type { FixtureRow, Repo } from "../repo.ts";
import { buildLeagueModel, predictWithModel } from "./strength.ts";
import type { LeagueModel } from "./strength.ts";
import { utcDateDashed } from "../time.ts";

export const LEAGUE_NAME: Record<LeagueCode, string> = {
  EPL: "Premier League", LALIGA: "La Liga", SERIE_A: "Serie A", BUNDESLIGA: "Bundesliga", LIGUE_1: "Ligue 1",
  C1: "Champions League", C2: "Europa League", C3: "Conference League",
};
export const DOMESTIC: LeagueCode[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"];
export const MISSING = "[THIEU DU LIEU - CAN BO SUNG THU CONG]";
export const OK_STATUS = "[DU LIEU CHUAN]";

export interface BaselineDeps {
  repo: Repo; providers: FixtureProvider[]; now: Date; leagues: LeagueCode[]; season: string;
  windowHours?: number; minGames?: number;
}
export interface BaselineReport {
  fixturesSynced: number; baselines: number; withProbabilities: number;
  skipped: { fixture: string; reason: string }[]; providerFailures: string[];
}

export async function runBaseline(d: BaselineDeps): Promise<BaselineReport> {
  const clubs = await d.repo.loadClubs();
  const matcher = new ClubMatcher(clubs, await d.repo.loadAliases());
  const clubById = new Map<string, ClubRef>(clubs.map((c) => [c.club_id, c]));
  const report: BaselineReport = { fixturesSynced: 0, baselines: 0, withProbabilities: 0, skipped: [], providerFailures: [] };
  const unknown = new Map<string, { alias: string; provider: string; league_code: string }>();
  const upcoming: { row: FixtureRow; league: LeagueCode }[] = [];
  const to = d.now.getTime() + (d.windowHours ?? 24) * 3600 * 1000;

  for (const league of d.leagues) {
    const res = await fetchFixtures(d.providers, league, d.season);
    report.providerFailures.push(...res.failures);
    const rows = res.fixtures.map((f) => {
      const hid = matcher.match(f.homeName, league);
      const aid = matcher.match(f.awayName, league);
      if (!hid) unknown.set(`${f.homeName}|${f.provider}`, { alias: f.homeName, provider: f.provider, league_code: league });
      if (!aid) unknown.set(`${f.awayName}|${f.provider}`, { alias: f.awayName, provider: f.provider, league_code: league });
      return toFixtureRow(f, hid, aid);
    });
    await d.repo.upsertFixtures(rows);
    report.fixturesSynced += rows.length;
    for (const r of rows) {
      const t = new Date(r.kickoff_utc).getTime();
      if (r.status === "NS" && t >= d.now.getTime() && t <= to) upcoming.push({ row: r, league });
    }
  }
  if (unknown.size) await d.repo.addPendingAliases([...unknown.values()]);

  upcoming.sort((a, b) => a.row.kickoff_utc.localeCompare(b.row.kickoff_utc));
  const baselineRows: Record<string, unknown>[] = [];
  const models = new Map<string, LeagueModel | null>();
  for (const { row, league } of upcoming) {
    const label = `${row.home_name} vs ${row.away_name}`;
    if (!row.home_club_id || !row.away_club_id) { report.skipped.push({ fixture: label, reason: "chua ghep duoc ten CLB (xem team_aliases_pending)" }); continue; }
    const ko = new Date(row.kickoff_utc);
    const home = clubById.get(row.home_club_id)!;
    const away = clubById.get(row.away_club_id)!;
    const base: Record<string, unknown> = {
      match_id: matchIdFromClubIds(ko, league, row.home_club_id, row.away_club_id),
      match_order: null,   // danh so theo gio da khi xuat file ngay (moi giai chay luot rieng)
      kickoff_time_gmt7: ko.toISOString(),   // ten cot cu; gia tri la thoi diem tuyet doi (UTC)
      league_name: LEAGUE_NAME[league], league_code: league,
      match_title: `${home.club_name} vs ${away.club_name}`,
      home_team: home.club_name, away_team: away.club_name, match_date: utcDateDashed(ko),
    };
    let pred = null;
    if (DOMESTIC.includes(league)) {
      if (!models.has(league)) models.set(league, buildLeagueModel(await d.repo.finishedFixtures(league, d.season)));
      const model = models.get(league);
      pred = model ? predictWithModel(model, row.home_club_id, row.away_club_id, d.minGames) : null;
    }
    if (pred) {
      Object.assign(base, {
        xg_home_baseline: pred.lambdaHome, xg_away_baseline: pred.lambdaAway,
        poisson_home_win_prob: pred.homePct, poisson_draw_prob: pred.drawPct, poisson_away_win_prob: pred.awayPct,
        xg_source: "goals_based", data_status: OK_STATUS,
      });
      report.withProbabilities++;
    } else {
      // C1/C2/C3 can Elo hoac xG de so sanh khac giai; thieu du so tran thi cung de trong. Khong dien so thay the (D1).
      Object.assign(base, { xg_source: null, data_status: MISSING });
      report.skipped.push({ fixture: label, reason: DOMESTIC.includes(league) ? "chua du so tran de tinh" : "giai cup can Elo/xG (buoc sau)" });
    }
    baselineRows.push(base);
  }
  await d.repo.upsertBaseline(baselineRows);
  await d.repo.logScans(baselineRows.map((b) => ({ match_id: String(b.match_id), stage: "G1", ok: b.data_status === OK_STATUS, note: String(b.data_status) })));
  report.baselines = baselineRows.length;
  await flushUsage(d.repo, d.providers, d.now);
  return report;
}
