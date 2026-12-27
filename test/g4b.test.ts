import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFootball } from "./legacySource.ts";
import { runAudit4b } from "../src/pipeline/audit4b.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";
import { fakeApiFootball } from "./fakeApiFootball.ts";
import type { DetailOpts, FxDef } from "./fakeApiFootball.ts";

const FX: FxDef[] = [
  { id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T15:00:00+00:00" },
  { id: 7002, home: "Chelsea", away: "Brentford", date: "2026-12-06T15:00:00+00:00" },
];
const NOW = new Date("2026-12-07T02:00:00Z");
const PAIRS = [["arsenal", "everton", "Arsenal", "Everton"], ["chelsea", "brentford", "Chelsea", "Brentford"]];
const pick = (sel = "HOME", odds = 1.6, stake = 35) => ({ market: "1X2", selection: sel, line: null, odds, stake, p_model: 0.8, p_market: 0.58, p_final: 0.65, edge: 0.07, market_code: `1X2_${sel}` });

function seed(repo: MemoryRepo, n: number, ft: string[], withPick = true) {
  PAIRS.slice(0, n).forEach(([h, a, hn, an], i) => {
    const id = `20261206_EPL_${h}_${a}`;
    repo.baselines.set(id, { match_id: id, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", league_name: "Premier League", match_title: `${hn} vs ${an}`,
      home_team: hn, away_team: an, match_order: i + 1, poisson_home_win_prob: 70, poisson_draw_prob: 20, poisson_away_win_prob: 10, xg_source: "goals_based", xg_home_baseline: 2.4, xg_away_baseline: 0.7 });
    repo.lockins.set(id, { match_id: id, execution_status: "FINAL_LOCKED", official_lineup_check: true, lfi_home_score: null, lfi_away_score: null,
      tier2_line_odds_stakes: withPick ? pick() : null, home_lineup_starters: [{ id: "100", role: "GK" }, { id: "103", role: "CB" }], away_lineup_starters: [{ id: "200", role: "GK" }] });
    repo.audits.set(id, { match_id: id, ft_score_actual: ft[i], audit_verified: true });
  });
}
const run = (repo: MemoryRepo, details: Record<number, DetailOpts>, now = NOW) =>
  runAudit4b({ repo, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, details }).fetch), now, season: "2026" });
const ID1 = "20261206_EPL_arsenal_everton";
const FT = (gh: number, ga: number, extra: Partial<DetailOpts> = {}): DetailOpts => ({ status: "FT", gh, ga, xg: [2.1, 0.6], ...extra });

test("GD4b: thang cuoc => xG that, PnL Tang 2, nhat ky phut (nuoi LFI/RQI), outcomes, khong co nguyen nhan thua", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo, 1, ["2-0"]);
  const r = await run(repo, { 7001: FT(2, 0) });
  assert.equal(r.finalized, 1, JSON.stringify(r));
  const a = repo.audits.get(ID1)!;
  assert.equal(a.xg_home_actual, 2.1); assert.equal(a.xg_away_actual, 0.6);
  assert.ok(Math.abs(Number(a.xg_variance) - (2.7 - 3.1)) < 1e-9);
  assert.ok(Math.abs(Number(a.net_pnl_coin) - 21) < 1e-9); assert.ok(Math.abs(Number(a.tier2_result_pnl) - 21) < 1e-9);
  assert.equal(a.root_cause_category, null);
  assert.ok(Math.abs(Number(a.roi_match) - 60) < 1e-9);   // ROI tinh theo %
  assert.equal(repo.minutes.length, 22);
  const gk = repo.minutes.find((m) => m.player_id === "af:100")!;
  assert.equal(gk.role, "GK"); assert.equal(gk.club_id, "arsenal"); assert.equal(gk.competition_kind, "domestic_league"); assert.equal(gk.rating, 7);
  assert.equal(repo.outcomes[0].result, "WIN");
  assert.equal(repo.scanRows.find((s) => s.stage === "G4B")!.ok, true);
  assert.ok(Array.isArray(a.defensive_errors_player_cards_actual));
  const again = await run(repo, { 7001: FT(2, 0) }, new Date(NOW.getTime() + 3600000));
  assert.equal(again.pending, 0);
});

test("GD4b: thua + the do som => L-01; thua khong ly do => L-02; hai L-02 lien tiep => vach do hieu chinh E-17", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo, 1, ["0-1"]);
  await run(repo, { 7001: FT(0, 1, { events: [{ minute: 30, team: "home", type: "Card", detail: "Red Card" }, { minute: 60, team: "away", type: "Goal", detail: "Normal Goal" }] }) });
  const a = repo.audits.get(ID1)!;
  assert.equal(a.net_pnl_coin, -35); assert.equal(a.root_cause_category, "L-01"); assert.ok(Number(a.rcii_index) >= 0.15);

  const r2 = new MemoryRepo(CLUBS); r2.clock = NOW; seed(r2, 1, ["0-1"]);
  r2.lockins.get(ID1)!.tier1_line_odds_stakes = pick();
  r2.audits.set("20261205_EPL_x_y", { match_id: "20261205_EPL_x_y", net_pnl_coin: -70, tier1_result_pnl: -35, tier2_result_pnl: -35, root_cause_category: "L-02", audit_timestamp: "2026-12-05T20:00:00Z", audit_payload: { total_stake: 35 } });
  await run(r2, { 7001: FT(0, 1, { events: [{ minute: 80, team: "away", type: "Goal", detail: "Normal Goal" }] }) });
  const b = r2.audits.get(ID1)!;
  assert.equal(b.root_cause_category, "L-02");
  assert.match(String(b.model_calibration_action), /VACH DO HIEU CHINH/);
  assert.ok(r2.errors.some((e) => e.code === "E-17"));
  assert.ok(Number(b.backtest_100matches_yield) < 0);

  const r3 = new MemoryRepo(CLUBS); r3.clock = NOW; seed(r3, 1, ["1-2"]);
  await run(r3, { 7001: FT(1, 2, { events: [{ minute: 10, team: "home", type: "Goal", detail: "Normal Goal" }, { minute: 50, team: "away", type: "Goal", detail: "Normal Goal" }, { minute: 70, team: "away", type: "Goal", detail: "Normal Goal" }] }) });
  assert.equal(r3.audits.get(ID1)!.root_cause_category, "L-04", "dan truoc roi bi lat keo");
});

test("GD4b: thang du bi the do som => thuong ung bien [L-01 NEUTRALIZED], khong co nguyen nhan thua", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo, 1, ["3-2"]);
  const g = (minute: number, team: "home" | "away") => ({ minute, team, type: "Goal" as const, detail: "Normal Goal" });
  await run(repo, { 7001: FT(3, 2, { events: [g(5, "home"), g(10, "home"), g(15, "home"), { minute: 20, team: "home", type: "Card", detail: "Red Card" }, g(50, "away"), g(60, "away")] }) });
  const a = repo.audits.get(ID1)!;
  assert.equal(a.root_cause_category, null);
  assert.ok(Number(a.managerial_adaptation_bonus) >= 0.15);
  assert.match(JSON.stringify(a.audit_payload), /L-01 NEUTRALIZED/);
});

test("GD4b: chua co xG that => chua dong (thu lai), sau 30 gio thi chot voi nhan thieu; khong dien xG thay the", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo, 1, ["2-0"]);
  const r = await run(repo, { 7001: { status: "FT", gh: 2, ga: 0, xg: null } });
  assert.equal(r.incomplete, 1); assert.equal(repo.scanRows.find((s) => s.stage === "G4B")!.ok, false);
  const a = repo.audits.get(ID1)!;
  assert.equal(a.xg_home_actual, null); assert.equal(a.xg_variance, null);
  assert.ok(Math.abs(Number(a.net_pnl_coin) - 21) < 1e-9, "PnL van duoc tat toan");
  const later = new Date("2026-12-08T22:00:00Z");   // 31 gio sau gio da
  repo.clock = later;
  const r2 = await run(repo, { 7001: { status: "FT", gh: 2, ga: 0, xg: null } }, new Date(later.getTime() + 40 * 60000));
  assert.equal(r2.finalized, 1);
  assert.equal(repo.scanRows.find((s) => s.stage === "G4B")!.ok, true);
  assert.match(String((repo.audits.get(ID1)!.audit_payload as { xg_note: string }).xg_note), /xG that khong co/);
});

test("GD4b: tran chua ket thuc theo nguon thi bo qua; ve xien tat toan khi du ty so, chia deu lai/lo vao tung tran, chi mot lan", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo, 2, ["2-0", "1-0"]);
  const live = await run(repo, { 7001: { status: "2H", gh: 1, ga: 0 }, 7002: { status: "NS" } });
  assert.equal(live.finalized, 0); assert.equal(live.skipped.length, 2);

  repo.tickets.set("20261206_T3_001", { ticket_id: "20261206_T3_001", ticket_date: "2026-12-06", tier: 3, legs: 2, gross_odds: 2.25, total_edge: 0.1, stake_coin: 15, status: "LOCKED", locked_at: null, deadline_at: null, result_pnl: null });
  for (const m of ["20261206_EPL_arsenal_everton", "20261206_EPL_chelsea_brentford"]) repo.legsRows.push({ ticket_id: "20261206_T3_001", match_id: m, market_code: "1X2_HOME", odds: 1.5, p_final: 0.8, edge: 0.04 });
  repo.clock = new Date(NOW.getTime() + 3600000);
  const r = await run(repo, { 7001: FT(2, 0), 7002: FT(1, 0) }, new Date(NOW.getTime() + 2 * 3600000));
  assert.equal(r.ticketsSettled, 1, JSON.stringify(r));
  const t = repo.tickets.get("20261206_T3_001")!;
  assert.equal(t.status, "SETTLED"); assert.ok(Math.abs(Number(t.result_pnl) - 15 * (2.25 - 1)) < 1e-9);
  const share = 15 * 1.25 / 2;
  const a1 = repo.audits.get(ID1)!;
  assert.ok(Math.abs(Number(a1.tier3_result_pnl) - share) < 1e-9);
  assert.ok(Math.abs(Number(a1.net_pnl_coin) - (21 + share)) < 1e-9);
  const r2 = await run(repo, { 7001: FT(2, 0), 7002: FT(1, 0) }, new Date(NOW.getTime() + 3 * 3600000));
  assert.equal(r2.ticketsSettled, 0);
  assert.ok(Math.abs(Number(repo.audits.get(ID1)!.net_pnl_coin) - (21 + share)) < 1e-9, "khong cong don lan hai");
});

test("GD4a co tat toan Tang 1/2 ngay khi co ty so (de phanh von trong ngay), chi voi dong FINAL_LOCKED", async () => {
  const { FootballData } = await import("../src/providers/footballData.ts");
  const { runResults } = await import("../src/pipeline/results.ts");
  const fd: typeof fetch = async () => new Response(JSON.stringify({ matches: [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "FINISHED",
    homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: 0, away: 1 } } }] }), { status: 200 });
  const repo = new MemoryRepo(CLUBS);
  seed(repo, 1, ["x"]); repo.audits.clear();
  const r = await runResults({ repo, providers: [new FootballData("t", fd)], now: new Date("2026-12-06T17:00:00Z"), season: "2026" });
  assert.equal(r.audited, 1);
  const a = repo.audits.get(ID1)!;
  assert.equal(a.ft_score_actual, "0-1"); assert.equal(a.net_pnl_coin, -35); assert.equal(a.tier2_result_pnl, -35);
  assert.equal(await repo.settledPnlForDate("20261206"), -35);

  const repo2 = new MemoryRepo(CLUBS);
  seed(repo2, 1, ["x"]); repo2.audits.clear();
  repo2.lockins.get(ID1)!.execution_status = "T1H_LINEUP_VERIFIED";
  await runResults({ repo: repo2, providers: [new FootballData("t", fd)], now: new Date("2026-12-06T17:00:00Z"), season: "2026" });
  assert.equal(repo2.audits.get(ID1)!.net_pnl_coin, undefined, "chua chot thi khong phai lenh cuoc");
});
