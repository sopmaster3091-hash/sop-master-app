// GD1: dong bo lich/ket qua, tinh xac suat Poisson theo ban thang, ghi baseline_scans. Moi so deu co nguon (D1).
import { ClubMatcher } from "../clubMatch.ts";
import type { ClubRef } from "../clubMatch.ts";
import { matchIdFromClubIds } from "../../engine/index.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureProvider, LeagueCode, OddsProvider } from "../providers/types.ts";
import { fetchFixtures, flushUsage } from "./providers.ts";
import { toFixtureRow } from "../repo.ts";
import type { BaselineRow, FixtureRow, Repo } from "../repo.ts";
import { buildLeagueModel, predictWithModel } from "./strength.ts";
import type { LeagueModel } from "./strength.ts";
import { scanWindowVn, utcDateDashed } from "../time.ts";
import { h2hFor, h2hKey, isSeeded } from "./h2h.ts";
import { ApiBudget } from "./apiBudget.ts";
import { FixtureLocator, OutOfBudget } from "./fixtureLocator.ts";
import { openingColumns, pickOpeningOdds } from "./openingOdds.ts";

export const LEAGUE_NAME: Record<LeagueCode, string> = {
  EPL: "Premier League", LALIGA: "La Liga", SERIE_A: "Serie A", BUNDESLIGA: "Bundesliga", LIGUE_1: "Ligue 1",
  C1: "Champions League", C2: "Europa League", C3: "Conference League",
};
export const DOMESTIC: LeagueCode[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"];
export const MISSING = "[THIEU DU LIEU - CAN BO SUNG THU CONG]";
export const OK_STATUS = "[DU LIEU CHUAN]";
const H2H_LAST = 5;
export const PARTIAL_STATUS = "[XG IT TRAN - THAM KHAO]";
export const PARTIAL_XG_SOURCE = "goals_based_partial";

export interface BaselineDeps {
  repo: Repo; providers: FixtureProvider[]; now: Date; leagues: LeagueCode[]; season: string;
  windowHours?: number; minGames?: number;
  /** Nguon ke (API-Football). Co thi GD1 lay ke mo cua that; khong co thi cot ke de trong (D1). */
  odds?: OddsProvider & FixtureProvider; dailyLimit?: number;
}
export interface BaselineReport {
  fixturesSynced: number; baselines: number; withProbabilities: number; withH2H: number; h2hFromDb: number; h2hFromApi: number; withPartialXg: number;
  openingOdds?: { filled: number; missing: number; stoppedEarly: string | null };
  skipped: { fixture: string; reason: string }[]; providerFailures: string[];
}

export async function runBaseline(d: BaselineDeps): Promise<BaselineReport> {
  const clubs = await d.repo.loadClubs();
  const matcher = new ClubMatcher(clubs, await d.repo.loadAliases());
  const clubById = new Map<string, ClubRef>(clubs.map((c) => [c.club_id, c]));
  const report: BaselineReport = { fixturesSynced: 0, baselines: 0, withProbabilities: 0, withH2H: 0, h2hFromDb: 0, h2hFromApi: 0, withPartialXg: 0, skipped: [], providerFailures: [] };
  const unknown = new Map<string, { alias: string; provider: string; league_code: string }>();
  const upcoming: { row: FixtureRow; league: LeagueCode }[] = [];
  // Chi quet cac tran trong cua so 16:30 den 04:00 sang hom sau (gio Viet Nam), tran da da thi bo. windowHours chi dung cho test.
  const win = d.windowHours !== undefined ? { fromMs: d.now.getTime(), toMs: d.now.getTime() + d.windowHours * 3600_000 } : scanWindowVn(d.now);
  const from = Math.max(win.fromMs, d.now.getTime()), to = win.toMs;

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
      if (r.status === "NS" && t >= from && t <= to) upcoming.push({ row: r, league });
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
    let partial = false;
    if (DOMESTIC.includes(league)) {
      if (!models.has(league)) models.set(league, buildLeagueModel(await d.repo.finishedFixtures(league, d.season)));
      const model = models.get(league);
      pred = model ? predictWithModel(model, row.home_club_id, row.away_club_id, d.minGames) : null;
      // Chua du so tran theo cong thuc day du: van tinh bang cung cong thuc voi nhung tran dang co, danh dau la tham khao.
      if (!pred && model) { pred = predictWithModel(model, row.home_club_id, row.away_club_id, 1); partial = pred !== null; }
    }
    if (pred) {
      Object.assign(base, {
        xg_home_baseline: pred.lambdaHome, xg_away_baseline: pred.lambdaAway,
        poisson_home_win_prob: pred.homePct, poisson_draw_prob: pred.drawPct, poisson_away_win_prob: pred.awayPct,
        xg_source: partial ? PARTIAL_XG_SOURCE : "goals_based", data_status: partial ? PARTIAL_STATUS : OK_STATUS,
      });
      report.withProbabilities++;
      if (partial) report.withPartialXg++;
    } else {
      // Giai cup can Elo/xG de so sanh khac giai (buoc sau); chua co tran nao de tinh thi de trong. Khong dien so thay the (D1).
      Object.assign(base, { xg_source: null, data_status: MISSING });
      report.skipped.push({ fixture: label, reason: DOMESTIC.includes(league) ? "chua co tran nao de tinh" : "giai cup can Elo/xG (buoc sau)" });
    }
    baselineRows.push(base);
  }
  let budget: ApiBudget | null = null;
  const fxIds = new Map<string, string>();
  if (d.odds && baselineRows.length) {
    const rep = { filled: 0, missing: 0, stoppedEarly: null as string | null };
    budget = await ApiBudget.create(d.repo, d.odds, d.now, d.dailyLimit, 0);
    const loc = new FixtureLocator(d.repo, d.odds, matcher, d.season, budget);
    for (const row of baselineRows) {
      if (rep.stoppedEarly) { rep.missing++; continue; }
      try {
        const fx = await loc.locate(row as unknown as BaselineRow);
        if (fx) fxIds.set(String(row.match_id), fx.provider_fixture_id);
        const books = fx ? await loc.oddsFor(row as unknown as BaselineRow, fx.provider_fixture_id) : null;
        const o = books ? pickOpeningOdds(books) : null;
        if (o) { Object.assign(row, openingColumns(o, d.now.toISOString())); rep.filled++; } else rep.missing++;
      } catch (e) {
        if (e instanceof OutOfBudget || (e instanceof ProviderError && (e.kind === "plan" || e.kind === "auth" || e.kind === "rate"))) { rep.stoppedEarly = (e as Error).message; rep.missing++; }
        else { rep.missing++; try { await d.repo.recordError("E-13", String(row.match_id), "G1", { message: String(e) }); } catch { /* bo qua */ } }
      }
    }
    report.openingOdds = rep;
  }
  // Lich su doi dau theo cap CLB: da luu thi doc CSDL (khong goi nguon); chua co thi lay 5 tran tu nguon dung mot lan roi luu.
  const needSeed: Record<string, unknown>[] = [];
  for (const row of baselineRows) {
    const rec = await d.repo.getH2H(h2hKey(String(row.match_id)));
    if (isSeeded(rec)) { if (rec!.items.length) { row.h2h_history = rec!.items; report.h2hFromDb++; } continue; }
    if (rec?.items.length) row.h2h_history = rec.items;
    needSeed.push(row);
  }
  if (needSeed.length && d.odds?.teamIdsFor && d.odds.headToHead && budget) {
    try {
      const ids = [...new Set(needSeed.map((r) => fxIds.get(String(r.match_id))).filter((x): x is string => !!x))];
      if (ids.length && budget.left() >= Math.ceil(ids.length / 20) + 1) {
        const teams = await d.odds.teamIdsFor(ids);
        for (const row of needSeed) {
          const tid = teams.get(fxIds.get(String(row.match_id)) ?? "");
          if (!tid) continue;
          if (budget.left() < 1) { report.providerFailures.push("het han muc API-Football, cac tran sau chua co H2H"); break; }
          try {
            const r = await h2hFor(d.repo, h2hKey(String(row.match_id)), () => d.odds!.headToHead!(tid.home, tid.away, H2H_LAST));
            if (r.items.length) row.h2h_history = r.items;
            if (r.fromApi) report.h2hFromApi++;
          } catch (err) { report.providerFailures.push(`h2h ${String(row.match_title)}: ${(err as Error).message}`); }
        }
      } else if (ids.length) report.providerFailures.push("khong du han muc API-Football de lay H2H hom nay");
    } catch (err) { report.providerFailures.push(`h2h: ${(err as Error).message}`); }
  }
  report.withH2H = baselineRows.filter((r) => Array.isArray(r.h2h_history) && r.h2h_history.length > 0).length;
  await d.repo.upsertBaseline(baselineRows);
  await d.repo.logScans(baselineRows.map((b) => ({ match_id: String(b.match_id), stage: "G1", ok: b.data_status === OK_STATUS, note: String(b.data_status) })));
  report.baselines = baselineRows.length;
  await flushUsage(d.repo, d.odds && !d.providers.includes(d.odds) ? [...d.providers, d.odds] : d.providers, d.now);
  return report;
}
