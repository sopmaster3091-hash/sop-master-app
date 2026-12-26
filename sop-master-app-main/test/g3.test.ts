import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFootball } from "./legacySource.ts";
import { evaluateMatch, pickStageG3, runLockin, stagesG3 } from "../src/pipeline/lockin.ts";
import { TRAP_LABEL } from "../src/pipeline/oddsAnalysis.ts";
import { tierStakes } from "../engine/index.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";
import { book1x2, bookFull, fakeApiFootball, lineupOf } from "./fakeApiFootball.ts";
import type { FxDef } from "./fakeApiFootball.ts";

const FX: FxDef[] = [
  { id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T15:00:00+00:00" },
  { id: 7002, home: "Chelsea", away: "Brentford", date: "2026-12-06T15:00:00+00:00" },
  { id: 7003, home: "Liverpool", away: "Fulham", date: "2026-12-06T15:00:00+00:00" },
];
const PAIRS = [["arsenal", "everton", "Arsenal", "Everton"], ["chelsea", "brentford", "Chelsea", "Brentford"], ["liverpool", "fulham", "Liverpool", "Fulham"]];
function seed(repo: MemoryRepo, n: number, lam: [number, number], src = "goals_based") {
  for (const [h, a, hn, an] of PAIRS.slice(0, n)) {
    const id = `20261206_EPL_${h}_${a}`;
    repo.baselines.set(id, { match_id: id, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", league_name: "Premier League", match_title: `${hn} vs ${an}`,
      home_team: hn, away_team: an, poisson_home_win_prob: 70, poisson_draw_prob: 20, poisson_away_win_prob: 10, xg_source: src, xg_home_baseline: lam[0], xg_away_baseline: lam[1] });
  }
}
const ID1 = "20261206_EPL_arsenal_everton";
const T_A = new Date("2026-12-06T14:00:00Z");   // 60 phut (T-1h) -> G3A
const T_B = new Date("2026-12-06T14:30:00Z");   // 30 phut -> G3B
const mk = (cfg: Parameters<typeof fakeApiFootball>[0]) => { const f = fakeApiFootball(cfg); return { odds: new ApiFootball("k", f.fetch), calls: f.calls }; };

test("chon moc GD3: G3A T-1h, G3B T-30p, G3C T-15p (phanh tran), ngoai cua so thi khong quet", () => {
  // 3 moc (cua so rong, khong con ho giua cac moc): T-1h (30 < m <= 60), T-30p (0 < m <= 30), T-15p (0 < m <= 15)
  assert.equal(pickStageG3(61), null); assert.equal(pickStageG3(60), "G3A"); assert.equal(pickStageG3(36), "G3A"); assert.equal(pickStageG3(31), "G3A", "T-31 truoc day la lo: nay van thuoc G3A");
  assert.equal(pickStageG3(30), "G3B"); assert.equal(pickStageG3(11), "G3B"); assert.equal(pickStageG3(10), "G3C"); assert.equal(pickStageG3(5), "G3C"); assert.equal(pickStageG3(1), "G3C", "con 1 phut van chot duoc neu doi hinh da co");
  assert.equal(pickStageG3(0), null, "da bong lan thi khong quet"); assert.equal(pickStageG3(-3), null);
  assert.deepEqual(stagesG3(12), ["G3B", "G3C"]); assert.deepEqual(stagesG3(15), ["G3B", "G3C"]); assert.deepEqual(stagesG3(16), ["G3B"]); assert.deepEqual(stagesG3(5), ["G3C", "G3B"], "<= 10 phut: G3C truoc");
  assert.equal(pickStageG3(15), "G3B", "15 phut van trong cua so G3B, G3B chua xong thi chot truoc");
  for (let m = 1; m <= 60; m++) assert.ok(pickStageG3(m), `moi phut tu T-60 den T-1 deu co mot moc (m=${m})`);
});

test("GD3: G3A ra Tang tam thoi, G3B chot FINAL_LOCKED va BAT BIEN; goals_based thi khong co Tang 1 nhung co Tang 2", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo, 1, [2.4, 0.7]);
  const { odds, calls } = mk({ fixtures: FX, books: { 7001: [bookFull("A", ["1.70", "3.80", "5.00"], -1, "1.90", "1.95"), bookFull("B", ["1.72", "3.70", "4.90"], -1, "1.92", "1.93")] } });
  const a = await runLockin({ repo, odds, now: T_A, season: "2026" });
  assert.equal(a.written, 1, JSON.stringify(a));
  const lock = repo.lockins.get(ID1)!;
  assert.equal(lock.execution_status, "T1H_LINEUP_VERIFIED"); assert.equal(lock.official_lineup_check, true);
  assert.equal(lock.tier1_line_odds_stakes, null, "goals_based khong dung Tang 1");
  const t2 = lock.tier2_line_odds_stakes as { stake: number; edge: number };
  assert.ok(t2 && t2.stake === 35 && t2.edge >= 0.02, JSON.stringify(t2));
  assert.equal((lock.top3_predictions_summary as unknown[]).length, 3);
  assert.equal(calls.details, 1); assert.equal(calls.oddsLeagueDate, 1);
  assert.equal(repo.oddsRows.find((r) => r.stage === "T1H")!.bookmaker, "CONSENSUS");
  assert.equal(repo.bankroll.get("2026-12-06")!.starting_coin, 2000);

  const b = await runLockin({ repo, odds: mk({ fixtures: FX, books: { 7001: [book1x2("A", "1.70", "3.80", "5.00")] } }).odds, now: T_B, season: "2026" });
  assert.equal(b.locked, 1);
  const locked = repo.lockins.get(ID1)!;
  assert.equal(locked.execution_status, "FINAL_LOCKED");
  assert.ok(locked.lock_timestamp && locked.lock_snapshot);
  const snap = JSON.stringify(locked);

  const again = await runLockin({ repo, odds: mk({ fixtures: FX, books: { 7001: [book1x2("A", "9.00", "9.00", "1.10")] } }).odds, now: new Date(T_B.getTime() + 60000), season: "2026" });
  assert.equal(again.considered, 0);
  assert.equal(JSON.stringify(repo.lockins.get(ID1)), snap, "da chot thi khong ghi de");
});

test("GD3: chua co doi hinh thi E-02, khong co du doan cuoc, thu lai o lan sau", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo, 1, [2.4, 0.7]); repo.clock = T_A;
  const books = { 7001: [book1x2("A", "1.70", "3.80", "5.00")] };
  await runLockin({ repo, odds: mk({ fixtures: FX, books, details: { 7001: { lineups: false } } }).odds, now: T_A, season: "2026" });
  const lock = repo.lockins.get(ID1)!;
  assert.equal(lock.execution_status, "PENDING"); assert.equal(lock.official_lineup_check, false);
  assert.equal(lock.risk_level_label, "NO_SIGNAL"); assert.equal(lock.tier2_line_odds_stakes, undefined);
  assert.equal(repo.scans.find((s) => s.stage === "G3A")!.ok, false);
  const later = new Date(T_A.getTime() + 15 * 60000);   // 45 phut con lai (van G3A), doi hinh da co
  await runLockin({ repo, odds: mk({ fixtures: FX, books }).odds, now: later, season: "2026" });
  assert.equal(repo.lockins.get(ID1)!.execution_status, "T1H_LINEUP_VERIFIED");
});

test("GD3: 3 tran manh cung khung gio => 1 ve xiên Tang 3 (uu tien nhieu chan nhat: 3 chan), khoa ngay, gan vao tung tran", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo, 3, [3.2, 0.4]);
  const strong = [book1x2("A", "1.33", "5.50", "10.00"), book1x2("B", "1.34", "5.40", "9.50")];
  const { odds } = mk({ fixtures: FX, books: { 7001: strong, 7002: strong, 7003: strong } });
  const r = await runLockin({ repo, odds, now: T_A, season: "2026" });
  assert.equal(r.written, 3, JSON.stringify(r));
  assert.equal(r.ticketsCreated, 1, JSON.stringify([...repo.lockins.values()].map((l) => (l.lockin_payload as { parlay_leg: unknown }).parlay_leg)));
  const t = [...repo.tickets.values()][0];
  assert.equal(t.tier, 3); assert.equal(t.status, "LOCKED"); assert.equal(t.legs, 3); assert.equal(t.stake_coin, 15);   // du chan thi ghep 3 chan, khong ha xuong 2 chan
  assert.ok(Number(t.gross_odds) >= 1.7);   // san Tang 3 = 1.7, khong con tran tren
  assert.equal(repo.legsRows.length, 3);
  assert.ok(String(t.ticket_id).startsWith("20261206_T3_"));
  assert.ok((repo.lockins.get(ID1)!.tier3_parlay_code_odds_stakes as { ticket_id: string }).ticket_id === t.ticket_id);
  // chay lai khong tao ve trung
  repo.clock = T_A;
  const again = await runLockin({ repo, odds: mk({ fixtures: FX, books: { 7001: strong, 7002: strong, 7003: strong } }).odds, now: new Date(T_A.getTime() + 15 * 60000), season: "2026" });
  assert.equal(again.ticketsCreated, 0); assert.equal(repo.tickets.size, 1);
});

test("GD3: thua nhieu trong ngay (phanh von muc 4) thi khong co du doan va khong ghep xien", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo, 1, [2.4, 0.7]);
  repo.audits.set("20261206_EPL_chelsea_brentford", { match_id: "20261206_EPL_chelsea_brentford", net_pnl_coin: -1100 });
  const { odds } = mk({ fixtures: FX, books: { 7001: [book1x2("A", "1.70", "3.80", "5.00")] } });
  await runLockin({ repo, odds, now: T_A, season: "2026" });
  const lock = repo.lockins.get(ID1)!;
  assert.ok(lock.tier2_line_odds_stakes == null);
  assert.ok((lock.lockin_payload as { codes: string[] }).codes.includes("E-12"));
  assert.equal(repo.bankroll.get("2026-12-06")!.brake_level, 4);
});

test("evaluateMatch: gay truc doc/bay odds loai keo ung ho ben do; thieu keo thi ghi thieu, khong bia", () => {
  const base = { homeClub: "arsenal", awayClub: "everton", log: [], kickoff: new Date("2026-12-06T15:00:00Z"), stakes: tierStakes(0), d6: { home: false, away: false },
    b: { match_id: ID1, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", home_team: "A", away_team: "B", match_title: "A vs B", xg_source: "xg_real", xg_home_baseline: 2.4, xg_away_baseline: 0.7 },
    lineups: { home: { ...lineupOf("Arsenal", "home"), teamName: "Arsenal", subs: [], starters: lineupOf("Arsenal", "home").startXI.map((x) => x.player) }, away: { ...lineupOf("Everton", "away"), teamName: "Everton", subs: [], starters: lineupOf("Everton", "away").startXI.map((x) => x.player) } } };
  const noOdds = evaluateMatch({ ...base, consensus: null, tracking: null } as never);
  assert.equal(noOdds.verified, true); assert.equal(noOdds.fields.tier1_line_odds_stakes, null); assert.ok(noOdds.labels.some((l) => /THIEU DU LIEU/.test(l)));
  assert.equal(noOdds.fields.top3_predictions_summary, null);
  const trapped = evaluateMatch({ ...base, consensus: { books: 2, handicap: -1, oddsHome: 1.9, oddsAway: 1.95, overunder: 2.5, oddsOver: 1.9, oddsUnder: 1.95, probs: { home: 0.58, draw: 0.24, away: 0.18 }, x12Odds: { home: 1.7, draw: 3.8, away: 5 }, perBookHomeProb: [0.58, 0.58] },
    tracking: { match_id: ID1, smart_money_signal: null, trap_odds_warning: TRAP_LABEL, tracking_payload: { trap_upper: "home" } } } as never);
  assert.ok(trapped.codes.includes("E-04"));
  const t1 = trapped.fields.tier1_line_odds_stakes as { selection: string; market: string } | null;
  assert.ok(!t1 || !(t1.market === "1X2" && t1.selection === "HOME"));
});

test("Top 3: moi thi truong mot keo, Edge duong, khong co hai phia cua cung thi truong", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo, 1, [2.4, 0.7]);
  const { odds } = mk({ fixtures: FX, books: { 7001: [bookFull("A", ["1.70", "3.80", "5.00"], -1, "1.90", "1.95"), bookFull("B", ["1.72", "3.70", "4.90"], -1, "1.92", "1.93")] } });
  await runLockin({ repo, odds, now: T_A, season: "2026" });
  const tp = repo.lockins.get(ID1)!.top3_predictions_summary as { market_code: string; edge: number }[];
  const mk3 = tp.map((x) => x.market_code.split("_")[0]);
  assert.equal(new Set(mk3).size, mk3.length, "mot thi truong chi mot keo: " + JSON.stringify(tp));
  assert.ok(tp.every((x) => x.edge > 0), "khong co Edge am: " + JSON.stringify(tp));
});
