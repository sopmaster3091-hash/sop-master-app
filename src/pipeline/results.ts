// GD4a (FT + 15p): ti so FT that, ket qua du doan 1X2, tat toan Tang 1/2, so phut thi dau thuc te vao player_minutes_log,
// cap nhat BXH / so do cup va phat Live Standings Trigger cho cac tran da muon cung ngay. xG chinh thuc, xien va nguyen nhan thua de GD4b.
// Moi phan phu (phut, BXH) chay doc lap: loi o do khong lam mat ti so da ghi.
import { ClubMatcher } from "../clubMatch.ts";
import { matchIdFromClubIds } from "../../engine/index.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureProvider, LeagueCode, NormFixture, OddsProvider, QuotaState } from "../providers/types.ts";
import { fetchFixtures, flushUsage } from "./providers.ts";
import { toFixtureRow } from "../repo.ts";
import { settleSingles } from "./settlement.ts";
import type { BaselineRow, FixtureRow, Repo } from "../repo.ts";
import { ApiBudget } from "./apiBudget.ts";
import { clubIdsFromMatchId, FixtureLocator, OutOfBudget } from "./fixtureLocator.ts";
import { advancedClubOf } from "./advance.ts";
import { minuteRows } from "./minutes.ts";
import { motivationOf, roundResults, ROUND_LOOKAHEAD_H, tableFor, ZONES } from "./standings.ts";
import type { EuroWinner, TableRow } from "./standings.ts";

export const FINISH_AFTER_MIN = 105;      // 90 phut + nghi + bu gio; chi de quyet dinh co nen hoi nguon hay chua
export const FIRST_CHECK_MIN = 120;       // GD4a: lan hoi ti so dau tien sau gio da (18:30 -> 20:30)
export const LOOKBACK_HOURS = 48;

export const MIN_STAGE = "G4A_MIN";
export const MIN_RETRY_MIN = 60;      // tran chua co danh sach cau thu thi hoi lai sau 60 phut, khong moi 15 phut
export const MIN_CHUNK = 5;

/** Nguon tra lich + ty so theo ngay UTC (LiveScore, SportAPI): cho tran ma nguon theo mua chua co ty so (vd C2, C3 ngoai goi football-data.org). */
export interface DaySource { name: FixtureProvider["name"]; fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]>; quota(): QuotaState }

export interface ResultsDeps {
  repo: Repo; providers: FixtureProvider[]; now: Date; season: string; daySources?: DaySource[];
  /** Nguon chi tiet tran (cau thu, phut). Khong co thi bo qua buoc ghi phut, ti so van ghi binh thuong. */
  details?: OddsProvider & FixtureProvider; dailyLimit?: number;
}
export interface ResultsReport {
  pending: number; audited: number; leaguesPolled: string[]; notFinalYet: number;
  minutes: { logged: number; pending: number; stoppedEarly: string | null };
  standings: { leagues: string[]; triggers: number };
}

export async function runResults(d: ResultsDeps): Promise<ResultsReport> {
  const from = new Date(d.now.getTime() - LOOKBACK_HOURS * 3600 * 1000).toISOString();
  const to = new Date(d.now.getTime() - FIRST_CHECK_MIN * 60 * 1000).toISOString();
  const baselines = await d.repo.baselinesSince(from.replace("Z", "+00:00"), to.replace("Z", "+00:00"));
  await warnExpired(d);
  const done = await d.repo.auditedMatchIds(baselines.map((b) => b.match_id));
  const pending = baselines.filter((b) => !done.has(b.match_id));
  const report: ResultsReport = { pending: pending.length, audited: 0, leaguesPolled: [], notFinalYet: 0, minutes: { logged: 0, pending: 0, stoppedEarly: null }, standings: { leagues: [], triggers: 0 } };
  const newly: BaselineRow[] = [];
  const scores = new Map<string, { gh: number; ga: number }>();
  if (pending.length > 0) await recordScores(d, pending, report, newly, scores);
  // Phut thi dau: moi tran da co ti so (ke ca tran audit o lan truoc ma chua co phut) cho den khi ghi duoc.
  const audited = [...baselines.filter((b) => done.has(b.match_id)), ...newly];
  // BXH + Live Standings Trigger chay TRUOC phut thi dau: goi Free chi cho 50 subrequest/lan chay, phut thi dau ton nhieu nhat nen de sau, khong lam mat BXH.
  if (newly.length) await updateStandings(d, newly, scores, report);
  if (d.details && audited.length) await logMinutes(d, audited, report);
  return report;
}

async function recordScores(d: ResultsDeps, pending: BaselineRow[], report: ResultsReport, newly: BaselineRow[], scores: Map<string, { gh: number; ga: number }>): Promise<void> {

  const clubs = await d.repo.loadClubs();
  const matcher = new ClubMatcher(clubs, await d.repo.loadAliases());
  const leagues = [...new Set(pending.map((b) => b.league_code))] as LeagueCode[];
  const finalByMatchId = new Map<string, { gh: number; ga: number }>();

  for (const league of leagues) {
    const res = await fetchFixtures(d.providers, league, d.season);
    report.leaguesPolled.push(league);
    const rows = res.fixtures.map((f) => toFixtureRow(f, matcher.match(f.homeName, league), matcher.match(f.awayName, league)));
    await d.repo.upsertFixtures(rows);
    if (ZONES[league]?.cup) await markAdvancement(d, league);
    for (const r of rows) {
      if (r.status === "FT" && r.home_club_id && r.away_club_id && r.goals_home != null && r.goals_away != null)
        finalByMatchId.set(matchIdFromClubIds(new Date(r.kickoff_utc), league, r.home_club_id, r.away_club_id), { gh: r.goals_home, ga: r.goals_away });
    }
  }

  // Tran ma nguon theo mua chua co ty so: hoi nguon theo ngay, lan luot.
  for (const src of d.daySources ?? []) {
    const asked = new Set<string>();
    for (const b of pending) {
      if (finalByMatchId.has(b.match_id)) continue;
      const league = b.league_code as LeagueCode, day = new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10);
      if (asked.has(`${league}|${day}`)) continue;
      asked.add(`${league}|${day}`);
      try {
        for (const f of await src.fixturesOnDate(league, d.season, day)) {
          const h = matcher.match(f.homeName, league), a = matcher.match(f.awayName, league);
          if (f.status === "FT" && h && a && f.goalsHome != null && f.goalsAway != null)
            finalByMatchId.set(matchIdFromClubIds(new Date(f.kickoffUtc), league, h, a), { gh: f.goalsHome, ga: f.goalsAway });
        }
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;   // nguon loi: thu nguon ke tiep
      }
    }
  }

  // Tat toan Tang 1/2 ngay o 4a de phanh von trong ngay co so lieu (xien va phan con lai de 4b)
  const locks = new Map((await d.repo.lockinsFor(pending.map((b) => b.match_id))).map((l) => [l.match_id, l]));
  const audits: Record<string, unknown>[] = [];
  const outcomes: Record<string, unknown>[] = [];
  for (const b of pending) {
    const fin = finalByMatchId.get(b.match_id);
    if (!fin) { report.notFinalYet++; continue; }
    newly.push(b);
    scores.set(b.match_id, fin);
    audits.push({
      match_id: b.match_id, match_order: b.match_order, league_name: b.league_name, match_title: b.match_title,
      ft_score_actual: `${fin.gh}-${fin.ga}`, audit_verified: true, audit_timestamp: d.now.toISOString(),
      ...pnlFields(settleSingles(locks.get(b.match_id), fin.gh, fin.ga)),
    });
    const ph = Number(b.poisson_home_win_prob), pd = Number(b.poisson_draw_prob), pa = Number(b.poisson_away_win_prob);
    if ([ph, pd, pa].every((x) => Number.isFinite(x) && x > 0)) {
      const pick = ph >= pd && ph >= pa ? "HOME" : pa >= pd ? "AWAY" : "DRAW";
      const actual = fin.gh > fin.ga ? "HOME" : fin.gh < fin.ga ? "AWAY" : "DRAW";
      outcomes.push({
        match_id: b.match_id, market: "1X2", selection: pick, model_prob: Math.max(ph, pd, pa) / 100,
        result: pick === actual ? "WIN" : "LOSE", settled_at: d.now.toISOString(),
      });
    }
  }
  await d.repo.upsertAudits(audits);
  await d.repo.upsertOutcomes(outcomes);
  await d.repo.logScans(audits.map((a) => ({ match_id: String(a.match_id), stage: "G4A", ok: true })));
  report.audited = audits.length;
  await flushUsage(d.repo, [...d.providers, ...((d.daySources ?? []) as unknown as FixtureProvider[])], d.now);
}

/** Tran vua roi khoi cua so 48 gio ma chua chot: ghi loi mot lan de kiem tay. */
async function warnExpired(d: ResultsDeps): Promise<void> {
  const at = (min: number) => new Date(d.now.getTime() - (LOOKBACK_HOURS * 60 + min) * 60000).toISOString().replace("Z", "+00:00");
  const old = await d.repo.baselinesSince(at(15), at(0));
  const done = await d.repo.auditedMatchIds(old.map((b) => b.match_id));
  for (const b of old) if (!done.has(b.match_id)) await d.repo.recordError("E-16", b.match_id, "G4A", { message: "qua 48 gio chua co ty so 90 phut, can kiem tay" });
}

async function logMinutes(d: ResultsDeps, audited: BaselineRow[], rep: ResultsReport): Promise<void> {
  const src = d.details!;
  try {
    const st = await d.repo.scanStatus(audited.map((b) => b.match_id), [MIN_STAGE]);
    const todo = audited.filter((b) => !st.some((s) => s.match_id === b.match_id && (s.ok === true || (s.done_at !== null && d.now.getTime() - new Date(s.done_at).getTime() < MIN_RETRY_MIN * 60000))));
    rep.minutes.pending = todo.length;
    if (todo.length === 0) return;
    const budget = await ApiBudget.create(d.repo, src, d.now, d.dailyLimit, 0);
    const loc = new FixtureLocator(d.repo, src, new ClubMatcher(await d.repo.loadClubs(), await d.repo.loadAliases()), d.season, budget);
    const locks = new Map((await d.repo.lockinsFor(todo.map((b) => b.match_id))).map((l) => [l.match_id, l]));
    for (let i = 0; i < todo.length; i += MIN_CHUNK) {
      const chunk = todo.slice(i, i + MIN_CHUNK);
      const fx = new Map<string, string>();
      for (const b of chunk) { const f = await loc.locate(b); if (f) fx.set(b.match_id, f.provider_fixture_id); }
      const ids = [...new Set(fx.values())];
      const det = new Map<string, Awaited<ReturnType<typeof src.fixtureDetails>>[number]>();
      if (ids.length) {
        if (budget.left() < 2 * ids.length) throw new OutOfBudget();   // chi tiet tran da xong ton toi 2 luot moi tran
        for (const x of await src.fixtureDetails(ids)) det.set(x.providerFixtureId, x);
      }
      for (const b of chunk) {
        const x = det.get(fx.get(b.match_id) ?? "");
        const rows = x && x.status === "FT" ? minuteRows(b, x, locks.get(b.match_id), src.name) : [];
        if (rows.length) { await d.repo.upsertMinutes(rows); rep.minutes.logged++; rep.minutes.pending--; }
        await d.repo.logScans([{ match_id: b.match_id, stage: MIN_STAGE, ok: rows.length > 0, note: rows.length ? undefined : "chua co danh sach cau thu/phut" }]);
      }
    }
  } catch (e) {
    if (e instanceof OutOfBudget || e instanceof ProviderError) rep.minutes.stoppedEarly = (e as Error).message;
    else { rep.minutes.stoppedEarly = String(e); try { await d.repo.recordError("E-13", null, "G4A", { message: String(e) }); } catch { /* bo qua */ } }
  }
  try { await flushUsage(d.repo, [src], d.now); } catch { /* bo qua */ }
}

/** Bang cau hinh co the chua ton tai (chua chay SQL): loi thi dung gia tri mac dinh trong code. */
async function safeRows<T>(f: () => Promise<T[]>): Promise<T[]> { try { return await f(); } catch { return []; } }

/** Cup: gan CLB di tiep cho cac tran loai truc tiep vua xong (tong hai luot, hiep phu, luan luu). Loi khong lam mat ti so da ghi. */
async function markAdvancement(d: ResultsDeps, league: string): Promise<void> {
  try {
    // Co ham SQL (knockout_ties luu ca luot di lan luot ve) thi dung no; chua chay SQL thi tinh tai cho tu fixtures_cache.
    if (await d.repo.refreshKnockoutTies(d.season)) return;
    const fin = await d.repo.finishedFixtures(league, d.season);
    const upd: FixtureRow[] = [];
    for (const f of fin) {
      const adv = advancedClubOf(f, fin);
      if (typeof adv === "string" && f.advanced_club_id !== adv) upd.push({ ...f, advanced_club_id: adv });
    }
    if (upd.length) await d.repo.upsertFixtures(upd);
  } catch (e) {
    try { await d.repo.recordError("E-13", null, "G4A", { message: `advancement: ${String(e)}` }); } catch { /* bo qua */ }
  }
}

/** Doi vo dich C1/C2/C3 mua nay (chi xet tu thang 5: cac tran chung ket). Chung ket den luan luu ma khong co ti so hiep phu thi bo qua, khong doan. */
async function euroWinnersOf(d: ResultsDeps, teamIds: Set<string>): Promise<EuroWinner[]> {
  const month = d.now.getUTCMonth() + 1;
  if (month < 5 || month > 7) return [];
  const out: EuroWinner[] = [], since = `${Number(d.season) + 1}-05-15`;
  for (const cup of ["C1", "C2", "C3"] as const) {
    const last = [...(await d.repo.finishedFixtures(cup, d.season))].sort((a, b) => b.kickoff_utc.localeCompare(a.kickoff_utc))[0];
    if (!last || last.kickoff_utc.slice(0, 10) < since || !last.home_club_id || !last.away_club_id) continue;
    const gh = last.et_goals_home ?? last.goals_home, ga = last.et_goals_away ?? last.goals_away;
    const w = last.advanced_club_id ?? (gh != null && ga != null && gh !== ga ? (gh > ga ? last.home_club_id : last.away_club_id) : null);
    if (w && teamIds.has(w)) out.push({ teamId: w, entry: cup === "C3" ? "EURO" : "C1" });
  }
  return out;
}

/** BXH / so do cup sau ket qua, roi he so dong luc cho cac tran con lai cua vong (bo qua tran da FINAL_LOCKED: khong doi dong da chot). */
async function updateStandings(d: ResultsDeps, newly: BaselineRow[], scores: Map<string, { gh: number; ga: number }>, rep: ResultsReport): Promise<void> {
  try {
    const nowMs = d.now.getTime();
    const iso = (ms: number) => new Date(ms).toISOString().replace("Z", "+00:00");
    for (const league of [...new Set(newly.map((b) => b.league_code))]) {
      let z = ZONES[league];
      if (!z) continue;
      const cached = await d.repo.finishedFixtures(league, d.season);
      // Tran vua co ty so (ke ca lay tu nguon theo ngay, chua nam trong fixtures_cache).
      const fresh = newly.filter((m) => m.league_code === league).flatMap((m) => {
        const ids = clubIdsFromMatchId(m.match_id, league), s = scores.get(m.match_id);
        return ids && s ? [{ league_code: league, season: d.season, status: "FT", kickoff_utc: new Date(m.kickoff_time_gmt7).toISOString(), home_club_id: ids.home, away_club_id: ids.away, goals_home: s.gh, goals_away: s.ga } as FixtureRow] : [];
      });
      const pair = (f: FixtureRow) => `${f.home_club_id}|${f.away_club_id}|${f.kickoff_utc.slice(0, 10)}`;
      const have = new Set(cached.map(pair));
      const fin = [...cached, ...fresh.filter((f) => !have.has(pair(f)))];
      let table = tableFor(league, fin, d.now);
      const saved = await safeRows(() => d.repo.standingsFor(league, d.season));
      const played = new Map(table.map((r) => [r.teamId, r.played]));
      // Cache thieu tran so voi bang da luu (thuong gap o cup) thi cong tran moi len bang da luu, khong tinh lai tu dau.
      const partial = saved.some((r) => (played.get(r.team_id) ?? 0) < Math.min(r.played ?? 0, z!.totalGames));
      const stamp = new Map(saved.map((r) => [r.team_id, r.updated_at ?? d.now.toISOString()]));
      if (partial) {
        const added = addResults(saved, fresh, z.cup ? z.totalGames : Infinity);
        table = added.table;
        for (const id of added.changed) stamp.set(id, d.now.toISOString());
      }
      if (table.length === 0) continue;
      await d.repo.upsertStandings(z.cup ? "cup_league_phase" : "league_standings", table.map((r) => ({
        league_code: league, season: d.season, team_id: r.teamId, position: r.position, played: r.played, points: r.points, goal_diff: r.gd, updated_at: partial ? stamp.get(r.teamId) : d.now.toISOString(),
      })));
      rep.standings.leagues.push(league);
      const later = (await d.repo.baselinesSince(iso(nowMs), iso(nowMs + ROUND_LOOKAHEAD_H * 3600_000))).filter((b) => b.league_code === league);
      if (later.length === 0) continue;
      const spot = z.cup ? undefined : (await safeRows(() => d.repo.euroSpots(d.season))).find((s) => s.league_code === league);
      if (spot) z = { ...z, c1: spot.c1_spots, euro: spot.euro_spots };   // bang euro_spots uu tien hon gia tri mac dinh trong ZONES
      const dbWinners = z.cup ? [] : (await safeRows(() => d.repo.euroCupWinners(d.season))).filter((w) => table.some((r) => r.teamId === w.winner_club_id));
      const winners = z.cup ? [] : dbWinners.length ? dbWinners.map((w) => ({ teamId: w.winner_club_id, entry: w.entry_tier })) : await euroWinnersOf(d, new Set(table.map((r) => r.teamId)));
      const locked = new Set((await d.repo.lockinsFor(later.map((b) => b.match_id))).filter((l) => l.execution_status === "FINAL_LOCKED").map((l) => l.match_id));
      const rows: Record<string, unknown>[] = [];
      for (const b of later) {
        const ids = clubIdsFromMatchId(b.match_id, b.league_code);
        if (!ids || locked.has(b.match_id)) continue;
        const results = roundResults(fin, ids.home, ids.away, nowMs);
        const h = motivationOf(table, ids.home, z, results, winners), a = motivationOf(table, ids.away, z, results, winners);
        rows.push({ match_id: b.match_id, league_code: league, season: d.season, motivation_home: h.factor, motivation_away: a.factor, reason: { home: h.reason, away: a.reason, roundResults: results.length }, computed_at: d.now.toISOString() });
      }
      if (rows.length) { await d.repo.upsertStandingsTriggers(rows); rep.standings.triggers += rows.length; }
    }
  } catch (e) {
    try { await d.repo.recordError("E-13", null, "G4A", { message: `standings: ${String(e)}` }); } catch { /* bo qua */ }
  }
}

/** Cong cac tran chua duoc tinh (ket thuc sau updated_at cua doi) len bang da luu. Hoa diem, hoa hieu so thi giu thu tu cu. */
export function addResults(saved: { team_id: string; position: number | null; played: number | null; points: number | null; goal_diff?: number | null; updated_at?: string | null }[], fresh: FixtureRow[], maxGames: number): { table: TableRow[]; changed: Set<string> } {
  const t = new Map(saved.map((r) => [r.team_id, { teamId: r.team_id, played: r.played ?? 0, points: r.points ?? 0, gf: 0, ga: 0, gd: r.goal_diff ?? 0, position: r.position ?? 99 }]));
  const until = new Map(saved.map((r) => [r.team_id, r.updated_at ? Date.parse(r.updated_at) : 0]));
  const changed = new Set<string>();
  for (const f of fresh) {
    const end = Date.parse(f.kickoff_utc) + FINISH_AFTER_MIN * 60000;
    for (const [id, gf, ga] of [[f.home_club_id!, f.goals_home!, f.goals_away!], [f.away_club_id!, f.goals_away!, f.goals_home!]] as [string, number, number][]) {
      const r = t.get(id);
      if (!r || end <= until.get(id)! || r.played >= maxGames) continue;
      r.played++; r.gd += gf - ga; r.points += gf > ga ? 3 : gf === ga ? 1 : 0; changed.add(id);
    }
  }
  const table = [...t.values()].sort((a, b) => b.points - a.points || b.gd - a.gd || a.position - b.position);
  table.forEach((r, i) => { r.position = i + 1; });
  return { table, changed };
}

function pnlFields(s: ReturnType<typeof settleSingles>): Record<string, unknown> {
  if (s.results.length === 0 && !s.score) return {};
  // Lai/lo rong gom ca ky so Tang 4; ky so van co cot rieng (tier4_score_result_pnl) de thong ke rieng. Ty le "keo co lai" o giao dien chi dem Tang 1+2.
  return { ...(s.results.length ? { tier1_result_pnl: s.tier1, tier2_result_pnl: s.tier2 } : {}), ...(s.score ? { tier4_score_result_pnl: s.tier4Score } : {}),
    net_pnl_coin: (s.tier1 ?? 0) + (s.tier2 ?? 0) + (s.tier4Score ?? 0) };
}
