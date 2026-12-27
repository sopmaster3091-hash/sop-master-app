import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFootball } from "./legacySource.ts";
import { runAudit4b, findLossAlert, findLossWarnings } from "../src/pipeline/audit4b.ts";
import { runLockin } from "../src/pipeline/lockin.ts";
import { outcomeOf, runBacktest, scoreRows } from "../src/pipeline/backtest.ts";
import { E17_LOCK } from "../src/repo.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";
import { bookFull, fakeApiFootball } from "./fakeApiFootball.ts";
import type { DetailOpts, FxDef } from "./fakeApiFootball.ts";

const FX: FxDef[] = [{ id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T15:00:00+00:00" }];
const ID1 = "20261206_EPL_arsenal_everton";
const NOW4B = new Date("2026-12-07T02:00:00Z");
const pick = { market: "1X2", selection: "HOME", line: null, odds: 1.6, stake: 35, p_model: 0.8, p_market: 0.58, p_final: 0.65, edge: 0.07, market_code: "1X2_HOME" };

function seed4b(repo: MemoryRepo) {
  repo.baselines.set(ID1, { match_id: ID1, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", league_name: "Premier League", match_title: "Arsenal vs Everton",
    home_team: "Arsenal", away_team: "Everton", match_order: 1, poisson_home_win_prob: 70, poisson_draw_prob: 20, poisson_away_win_prob: 10, xg_source: "goals_based", xg_home_baseline: 2.4, xg_away_baseline: 0.7 });
  repo.lockins.set(ID1, { match_id: ID1, execution_status: "FINAL_LOCKED", official_lineup_check: true, lfi_home_score: null, lfi_away_score: null, tier1_line_odds_stakes: pick, tier2_line_odds_stakes: pick,
    home_lineup_starters: [{ id: "100", role: "GK" }], away_lineup_starters: [{ id: "200", role: "GK" }] });
  repo.audits.set(ID1, { match_id: ID1, ft_score_actual: "0-1", audit_verified: true });
}
const lose = (repo: MemoryRepo) => runAudit4b({ repo, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, details: { 7001: { status: "FT", gh: 0, ga: 1, xg: [2.1, 0.6], events: [{ minute: 80, team: "away", type: "Goal", detail: "Normal Goal" }] } as DetailOpts } }).fetch), now: NOW4B, season: "2026" });
const prevL02 = (id: string, ts: string) => ({ match_id: id, net_pnl_coin: -70, tier1_result_pnl: -35, tier2_result_pnl: -35, root_cause_category: "L-02", audit_timestamp: ts, audit_payload: { total_stake: 35 } });

test("E-17: hai L-02 lien tiep => dat khoa E17_LOCK (dung that, khong chi ghi nhat ky), roi_unit = pct", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW4B; seed4b(repo);
  repo.audits.set("20261205_EPL_x_y", prevL02("20261205_EPL_x_y", "2026-12-05T20:00:00Z"));
  await lose(repo);
  assert.ok(repo.errors.some((e) => e.code === "E-17"));
  const f = await repo.getFlag(E17_LOCK);
  assert.equal(f?.active, true); assert.ok(f?.reason);
  assert.equal(repo.audits.get(ID1)!.roi_unit, "pct");
});

test("E-17: mot L-02 don le thi KHONG khoa", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW4B; seed4b(repo);
  await lose(repo);
  assert.equal(await repo.getFlag(E17_LOCK), null);
});

test("E-17: sau khi mo khoa, L-02 truoc moc mo khoa khong con duoc dem; L-02 sau moc van dem", async () => {
  const unlockAt = new Date("2026-12-06T12:00:00Z");
  const a = new MemoryRepo(CLUBS); a.clock = NOW4B; seed4b(a);
  a.audits.set("20261205_EPL_x_y", prevL02("20261205_EPL_x_y", "2026-12-05T20:00:00Z"));   // truoc moc mo khoa
  await a.setFlag(E17_LOCK, true, { reason: "test" }, new Date("2026-12-05T21:00:00Z"));
  await a.setFlag(E17_LOCK, false, { by: "tay" }, unlockAt);
  await lose(a);
  assert.equal((await a.getFlag(E17_LOCK))?.active, false, "chuoi dem lai tu dau => khong khoa lai");

  const b = new MemoryRepo(CLUBS); b.clock = NOW4B; seed4b(b);
  b.audits.set("20261206_EPL_x_y", prevL02("20261206_EPL_x_y", "2026-12-06T20:00:00Z"));   // sau moc mo khoa
  await b.setFlag(E17_LOCK, true, { reason: "test" }, new Date("2026-12-05T21:00:00Z"));
  await b.setFlag(E17_LOCK, false, { by: "tay" }, unlockAt);
  await lose(b);
  assert.equal((await b.getFlag(E17_LOCK))?.active, true);
});

// ---- GD3 ----
const T_A = new Date("2026-12-06T14:00:00Z");
const g3 = async (locked: boolean) => {
  const repo = new MemoryRepo(CLUBS);
  repo.baselines.set(ID1, { match_id: ID1, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", league_name: "Premier League", match_title: "Arsenal vs Everton",
    home_team: "Arsenal", away_team: "Everton", poisson_home_win_prob: 70, poisson_draw_prob: 20, poisson_away_win_prob: 10, xg_source: "goals_based", xg_home_baseline: 2.4, xg_away_baseline: 0.7 });
  if (locked) await repo.setFlag(E17_LOCK, true, { reason: "test" }, T_A);
  const f = fakeApiFootball({ fixtures: FX, books: { 7001: [bookFull("A", ["1.70", "3.80", "5.00"], -1, "1.90", "1.95"), bookFull("B", ["1.72", "3.70", "4.90"], -1, "1.92", "1.93")] } });
  const rep = await runLockin({ repo, odds: new ApiFootball("k", f.fetch), now: T_A, season: "2026" });
  return { repo, rep };
};

test("GD3: khoa E-17 dang bat => khong phat tin hieu moi, ghi nhan E-17, khong tao xien; doi chung: khong khoa thi co tin hieu", async () => {
  const free = await g3(false);
  assert.ok(free.repo.lockins.get(ID1)!.tier2_line_odds_stakes, "doi chung phai co Tang 2");
  assert.equal(free.rep.e17Locked, false);

  const { repo, rep } = await g3(true);
  const lk = repo.lockins.get(ID1)!;
  assert.equal(rep.e17Locked, true);
  assert.equal(lk.tier1_line_odds_stakes, null); assert.equal(lk.tier2_line_odds_stakes, null);
  assert.equal(lk.risk_level_label, "NO_SIGNAL");
  assert.match(JSON.stringify(lk.lockin_payload), /E-17/);
  assert.equal((lk.lockin_payload as { parlay_leg: unknown }).parlay_leg, null);
  assert.equal(rep.ticketsCreated, 0);
});

// ---- Backtest ----
test("backtest: Brier va log-loss dung cong thuc; mau < 100 thi gan nhan mau nho", () => {
  assert.equal(outcomeOf("2-1"), 0); assert.equal(outcomeOf("1-1"), 1); assert.equal(outcomeOf("0-3"), 2); assert.equal(outcomeOf("x"), null);
  const perfect = scoreRows([{ matchId: "a", p: [100, 0, 0], outcome: 0 }]);
  assert.ok(Math.abs(perfect.brier!) < 1e-12); assert.ok(Math.abs(perfect.logLoss!) < 1e-5); assert.equal(perfect.accuracy, 1);
  const uniform = scoreRows([{ matchId: "a", p: [1, 1, 1], outcome: 1 }]);
  assert.ok(Math.abs(uniform.brier! - 2 / 3) < 1e-12); assert.ok(Math.abs(uniform.logLoss! - Math.log(3)) < 1e-12);
  assert.equal(uniform.enough, false); assert.match(uniform.note, /MAU NHO/);
  // 70/20/10 va chu nha thang: Brier = 0.3^2 + 0.2^2 + 0.1^2 = 0.14; log-loss = -ln 0.7
  const one = scoreRows([{ matchId: "a", p: [70, 20, 10], outcome: 0 }]);
  assert.ok(Math.abs(one.brier! - 0.14) < 1e-12); assert.ok(Math.abs(one.logLoss! + Math.log(0.7)) < 1e-12);
  assert.equal(scoreRows(Array.from({ length: 100 }, (_, i) => ({ matchId: String(i), p: [70, 20, 10] as [number, number, number], outcome: 0 as const }))).enough, true);
  assert.equal(scoreRows([]).n, 0);
});

test("backtest: doc xac suat GD1 + ty so 90 phut tu database, bo qua tran thieu du lieu", async () => {
  const repo = new MemoryRepo(CLUBS); seed4b(repo);
  repo.audits.set("20261201_EPL_a_b", { match_id: "20261201_EPL_a_b", ft_score_actual: "1-1", audit_verified: true });   // khong co baseline => bo qua
  const r = await runBacktest(repo);
  assert.equal(r.n, 1); assert.equal(r.skipped, 1);
  assert.ok(Math.abs(r.brier! - (0.7 ** 2 + 0.2 ** 2 + 0.9 ** 2)) < 1e-12);   // ket qua 0-1: khach thang => (0.7)^2 + (0.2)^2 + (1-0.1)^2
});

test("E-17: tran thang (hoac hoa keo) xen giua cat chuoi, khong khoa", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW4B; seed4b(repo);
  repo.audits.set("20261205_EPL_x_y", prevL02("20261205_EPL_x_y", "2026-12-05T20:00:00Z"));
  repo.audits.set("20261206_EPL_a_b", { match_id: "20261206_EPL_a_b", net_pnl_coin: 20, tier1_result_pnl: 20, root_cause_category: null, audit_timestamp: "2026-12-06T01:00:00Z", audit_payload: { total_stake: 35 } });
  await lose(repo);
  assert.equal(await repo.getFlag(E17_LOCK), null);
});

test("E-17: gio 1 tran can 2 tran lien tiep thua ca 2 keo; gio nhieu tran can lo qua 80 Coin", () => {
  const m = (match_id: string, kickoff: number, t1: number | null, t2: number | null, fresh = true) => ({ match_id, kickoff, t1, t2, fresh });
  assert.deepEqual(findLossAlert([m("b", 2, -45, -35), m("a", 1, -45, -35)])?.ids, ["a", "b"]);
  assert.equal(findLossAlert([m("b", 2, -45, 31.8), m("a", 1, -45, 35)]), null, "moi tran con 1 keo thang");
  assert.equal(findLossAlert([m("b", 2, null, -35), m("a", 1, -45, -35)]), null, "chi 1 keo don");
  assert.equal(findLossAlert([m("c", 3, -1, -1), m("b", 2, 10, null), m("a", 1, -1, -1)]), null);
  assert.equal(findLossAlert([m("a", 1, -45, -35), m("b", 1, null, -1)])?.ids.length, 2, "lo 81");
  assert.equal(findLossAlert([m("a", 1, -45, -35), m("b", 1, null, 0)]), null, "lo dung 80");
  assert.equal(findLossAlert([m("a", 1, -45, -45), m("b", 1, 100, null)]), null, "tran thang bu lai");
  assert.equal(findLossAlert([m("b", 2, -45, -35, false), m("a", 1, -45, -35, false)]), null);
});

test("canh bao thua (khong khoa): gio am hoac co tran thua ca 2 keo, chay lai khong bao trung", () => {
  const m = (match_id: string, kickoff: number, t1: number | null, t2: number | null) => ({ match_id, kickoff, t1, t2, fresh: true });
  const g = [m("d_EPL_a_b", 1, -45, -35), m("d_EPL_c_d", 1, 100, 50)];
  assert.equal(findLossAlert(g), null);
  assert.equal(findLossWarnings(g, new Set(["d_EPL_a_b"])).lines.length, 1, "co tran thua ca 2 keo du gio van lai");
  assert.equal(findLossWarnings([m("d_EPL_a_b", 1, -45, 35)], new Set(["d_EPL_a_b"])).lines.length, 1, "gio am nhe");
  assert.equal(findLossWarnings([m("d_EPL_a_b", 1, -45, 60)], new Set(["d_EPL_a_b"])).lines.length, 0);
  assert.equal(findLossWarnings(g, new Set()).lines.length, 0, "chay lai");
});
