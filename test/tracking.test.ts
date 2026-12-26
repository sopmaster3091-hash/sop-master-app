import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFootball, normalizeOdds } from "./legacySource.ts";
import { flowDirection } from "../src/pipeline/oddsAnalysis.ts";
import { buildConsensus, crossCheck, marketInput, movement, NEED_TWO, TRAP_LABEL } from "../src/pipeline/oddsAnalysis.ts";
import { clubIdsFromMatchId, pickStage, runTracking } from "../src/pipeline/tracking.ts";
import { MISSING } from "../src/pipeline/baseline.ts";
import { modelCandidates } from "../engine/index.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";
import { bet, bookFull, fakeApiFootball } from "./fakeApiFootball.ts";
import type { FxDef } from "./fakeApiFootball.ts";

const book = (name: string, x: [string, string, string], ahHome: string, ahAway: string, over: string, under: string) => ({
  name, bets: [
    bet("Match Winner", [["Home", x[0]], ["Draw", x[1]], ["Away", x[2]]]),
    bet("Asian Handicap", [["Home -1", ahHome], ["Away +1", ahAway], ["Home -0.5", "1.55"], ["Away +0.5", "2.45"]]),
    bet("Goals Over/Under", [["Over 2.5", over], ["Under 2.5", under], ["Over 3.5", "2.60"], ["Under 3.5", "1.50"]]),
    bet("Asian Handicap First Half", [["Home -0.5", "9.99"], ["Away +0.5", "9.99"]]),
  ],
});
const raw = (bk: ReturnType<typeof book>[]) => [{ fixture: { id: 7001 }, bookmakers: bk }];

test("chuan hoa keo API-Football: 1X2, chap (khach la doi cua nha), tai/xiu, bo qua keo hiep 1 va gia <= 1", () => {
  const out = normalizeOdds(raw([book("Bet365", ["1.60", "4.00", "5.50"], "2.00", "1.85", "1.90", "1.95")]));
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].x12, { home: 1.6, draw: 4, away: 5.5 });
  assert.deepEqual(out[0].ah.find((a) => a.line === -1), { line: -1, home: 2, away: 1.85 });
  assert.ok(!out[0].ah.some((a) => a.home === 9.99), "khong lay chap hiep 1");
  assert.equal(out[0].ou.length, 2);
  assert.equal(normalizeOdds(raw([{ name: "X", bets: [bet("Match Winner", [["Home", "0.9"], ["Draw", "3"], ["Away", "4"]])] }] as never)).length, 0);
});

test("dong thuan: dong chinh la dong hai gia gan nhau nhat; 1X2 bo bien tong 1; doi chieu nha cai", () => {
  const books = normalizeOdds(raw([book("A", ["1.60", "4.00", "5.50"], "2.00", "1.85", "1.90", "1.95"), book("B", ["1.62", "3.90", "5.40"], "2.02", "1.83", "1.92", "1.93")]));
  const c = buildConsensus(books);
  assert.equal(c.handicap, -1);
  assert.equal(c.overunder, 2.5);
  assert.ok(Math.abs(c.probs!.home + c.probs!.draw + c.probs!.away - 1) < 1e-9);
  assert.equal(crossCheck(c), "KHOP");
  assert.equal(crossCheck(buildConsensus(books.slice(0, 1))), "MOT_NGUON");
  const lech = buildConsensus(normalizeOdds(raw([book("A", ["1.60", "4", "5.5"], "2", "1.85", "1.9", "1.95"), book("B", ["2.30", "3.4", "3.0"], "2", "1.85", "1.9", "1.95")])));
  assert.equal(crossCheck(lech), "LECH");
  assert.equal(crossCheck(buildConsensus([])), "KHONG_CO_1X2");
  const m = marketInput(c);
  assert.ok(m.x12 && m.ah && m.ou);
});

test("ung vien Edge: 0.3 mo hinh + 0.7 thi truong; tong Edge moi thi truong = 0; thieu keo thi it ung vien", () => {
  const c = buildConsensus(normalizeOdds(raw([book("A", ["1.60", "4.00", "5.50"], "2.00", "1.85", "1.90", "1.95")])));
  const cands = modelCandidates(2.4, 0.7, marketInput(c));
  assert.equal(cands.length, 7);
  const x = cands.filter((k) => k.market === "1X2");
  assert.ok(Math.abs(x.reduce((s, k) => s + k.edge, 0)) < 1e-9);
  const home = x.find((k) => k.selection === "HOME")!;
  assert.ok(Math.abs(home.edge - 0.3 * (home.pModel - home.pMarket)) < 1e-9);
  assert.equal(modelCandidates(2.4, 0.7, {}).length, 0);
  // D6: bien an toan keo mo hinh ve phia thi truong => Edge nho di
  const d6 = modelCandidates(2.4, 0.7, marketInput(c), 0.3, 0.1).find((k) => k.market === "1X2" && k.selection === "HOME")!;
  assert.ok(Math.abs(d6.edge) < Math.abs(home.edge));
});

test("bien dong: 1 moc thi chua so sanh; R5: chap giam nhung gia cua tren tang => [BAY ODDS NHA CAI]", () => {
  const P = (h: number | null, oh: number | null, oa: number | null, p: number | null) => ({ handicap: h, oddsHome: oh, oddsAway: oa, homeProb: p });
  assert.equal(movement(null, P(-1, 1.9, 1.95, 0.6)).smartMoney, NEED_TWO);
  assert.match(movement(P(-0.5, 1.9, 1.95, 0.55), P(-1, 1.9, 1.95, 0.6)).smartMoney, /nha/);
  assert.match(movement(P(-1, 1.9, 1.95, 0.6), P(-0.5, 1.9, 1.95, 0.55)).smartMoney, /khach/);
  assert.equal(movement(P(-1, 1.9, 1.95, 0.6), P(-1, 1.9, 1.95, 0.605)).smartMoney, "On dinh");
  const trap = movement(P(-1, 1.9, 1.95, 0.6), P(-0.75, 2.0, 1.9, 0.6));
  assert.equal(trap.trap, TRAP_LABEL); assert.equal(trap.upper, "home"); assert.ok(trap.trapped);
  assert.equal(movement(P(-1, 1.9, 1.95, 0.6), P(-0.75, 1.8, 2.0, 0.6)).trapped, false, "gia cua tren giam thi khong phai bay");
  assert.equal(movement(P(1, 1.9, 1.95, 0.4), P(0.75, 1.9, 2.02, 0.4)).upper, "away", "chap duong: khach la cua tren");
  // Nguong bay odds 0,06: tang 0,05 chua du, tang 0,06 la du
  assert.equal(movement(P(-1, 1.9, 1.95, 0.6), P(-0.75, 1.95, 1.9, 0.6)).trapped, false, "tang 0,05 chua phai bay");
  assert.equal(movement(P(-1, 1.9, 1.95, 0.6), P(-0.75, 1.96, 1.9, 0.6)).trapped, true, "tang 0,06 la bay");
});

test("chon moc GD2: G2A T-180..T-136, G2B T-120..T-81; tach club_id tu match_id", () => {
  // GD2 dung 2 lan: T-3h (150 < m <= 180) va T-2h (90 < m <= 120)
  assert.equal(pickStage(181), null); assert.equal(pickStage(180), "G2A"); assert.equal(pickStage(136), "G2A"); assert.equal(pickStage(135), null);
  assert.equal(pickStage(121), null); assert.equal(pickStage(120), "G2B"); assert.equal(pickStage(81), "G2B"); assert.equal(pickStage(80), null);
  assert.deepEqual(clubIdsFromMatchId("20261206_SERIE_A_inter_ac-milan", "SERIE_A"), { home: "inter", away: "ac-milan" });
  assert.equal(clubIdsFromMatchId("20261206_EPL_arsenal", "EPL"), null);
});

const FX: FxDef[] = [
  { id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T15:00:00+00:00" },
  { id: 7002, home: "Chelsea", away: "Brentford", date: "2026-12-06T15:00:00+00:00" },
];
function seed(repo: MemoryRepo, n = 1) {
  const defs = [["arsenal", "everton", "Arsenal", "Everton"], ["chelsea", "brentford", "Chelsea", "Brentford"]];
  for (const [h, a, hn, an] of defs.slice(0, n)) {
    const id = `20261206_EPL_${h}_${a}`;
    repo.baselines.set(id, { match_id: id, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", league_name: "Premier League", match_title: `${hn} vs ${an}`,
      home_team: hn, away_team: an, poisson_home_win_prob: 70, poisson_draw_prob: 20, poisson_away_win_prob: 10, xg_source: "goals_based", xg_home_baseline: 2.4, xg_away_baseline: 0.7 });
  }
}
const T_A = new Date("2026-12-06T12:10:00Z");   // 170 phut truoc 15:00Z -> G2A
const T_B = new Date("2026-12-06T13:10:00Z");   // 110 phut -> G2B
const B1 = [bookFull("A", ["1.60", "4.00", "5.50"], -1, "1.90", "1.95"), bookFull("B", ["1.62", "3.90", "5.40"], -1, "1.92", "1.93")];
const B2 = [bookFull("A", ["1.60", "4.00", "5.50"], -0.75, "2.05", "1.85"), bookFull("B", ["1.62", "3.90", "5.40"], -0.75, "2.03", "1.87")];

test("GD2 tron ven: G2A ghi keo + Edge da thi truong, G2B so sanh va bat bay odds R5; lay keo theo lo; khong quet trung", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo, 2);
  const a = fakeApiFootball({ fixtures: FX, books: { 7001: B1, 7002: B1 } });
  const r = await runTracking({ repo, odds: new ApiFootball("k", a.fetch), now: T_A, season: "2026" });
  assert.equal(r.tracked, 2, JSON.stringify(r));
  assert.equal(a.calls.oddsLeagueDate, 1, "2 tran cung giai cung ngay chi ton 1 luot keo");
  assert.equal(a.calls.fixturesOnDate, 1);
  const t = repo.tracking.get("20261206_EPL_arsenal_everton")!;
  assert.equal(t.handicap_current, -1); assert.equal(t.overunder_current, 2.5);
  assert.ok(Number(t.expected_edge_current) > 0);
  assert.ok(Number(t.odds_1x2_home_current) > 1 && Number(t.odds_1x2_draw_current) > 1 && Number(t.odds_1x2_away_current) > 1, "1X2 thap phan chau Au");
  assert.ok(Number(t.odds_home_current) > 0 && Number(t.odds_home_current) < 1.5 && Number(t.odds_over_current) > 0, "chap, tai/xiu kieu Hong Kong");
  assert.equal(t.market_volume_trend, MISSING); assert.equal(t.smart_money_signal, NEED_TWO);
  assert.equal(repo.oddsRows[0].stage, "T3H");

  repo.clock = T_A;
  const again = await runTracking({ repo, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: { 7001: B1 } }).fetch), now: new Date(T_A.getTime() + 60000), season: "2026" });
  assert.equal(again.considered, 0, "G2A da xong thi khong quet lai");

  const b = fakeApiFootball({ fixtures: FX, books: { 7001: B2, 7002: B1 } });
  const rb = await runTracking({ repo, odds: new ApiFootball("k", b.fetch), now: T_B, season: "2026" });
  assert.equal(rb.tracked, 2);
  assert.equal(b.calls.fixturesOnDate, 0, "da co fixture trong cache");
  const t2 = repo.tracking.get("20261206_EPL_arsenal_everton")!;
  assert.equal(t2.trap_odds_warning, TRAP_LABEL);
  assert.equal((t2.tracking_payload as { trap_upper: string }).trap_upper, "home");
  assert.ok(repo.errors.some((e) => e.code === "E-04"));
  assert.equal(repo.tracking.get("20261206_EPL_chelsea_brentford")!.trap_odds_warning, "Khong phat hien");
});

test("GD2: nguon chua co keo thi khong bia; G2B khong de len du lieu G2A da co; het han muc thi dung truoc khi goi", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo);
  const id = "20261206_EPL_arsenal_everton";
  const a = await runTracking({ repo, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: {} }).fetch), now: T_A, season: "2026" });
  assert.equal(a.tracked, 0);
  assert.equal(repo.tracking.get(id)!.data_status_tracking, MISSING); assert.equal(repo.tracking.get(id)!.handicap_current, null);
  assert.equal(repo.oddsRows.length, 0); assert.equal(repo.scans.find((s) => s.stage === "G2A")!.ok, false);

  const repo2 = new MemoryRepo(CLUBS); seed(repo2);
  await runTracking({ repo: repo2, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: { 7001: B1 } }).fetch), now: T_A, season: "2026" });
  const before = JSON.stringify(repo2.tracking.get(id));
  await runTracking({ repo: repo2, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: {} }).fetch), now: T_B, season: "2026" });
  assert.equal(JSON.stringify(repo2.tracking.get(id)), before);

  const repo3 = new MemoryRepo(CLUBS); seed(repo3); repo3.usage.apifootball = 95;
  const c = fakeApiFootball({ fixtures: FX, books: { 7001: B1 } });
  const r3 = await runTracking({ repo: repo3, odds: new ApiFootball("k", c.fetch), now: T_A, season: "2026" });
  assert.equal(r3.tracked, 0); assert.ok(r3.stoppedEarly); assert.equal(c.calls.total, 0);
});

import { fullMovement } from "../src/pipeline/sideMarkets.ts";
test("fullMovement: cung dong thi so gia, doi dong thi ghi dong keo", () => {
  const open = { handicap: -0.5, odds_home: 2.0, odds_away: 1.9, overunder: 3, odds_over: 2.0, odds_under: 1.9, odds_1x2: { odds: { home: 1.94, draw: 3.5, away: 3.34 } } };
  const now = { ...open, odds_home: 2.08, odds_1x2: { odds: { home: 2.08, draw: 3.67, away: 3.35 } } };
  const r = fullMovement(open, now);
  assert.ok(r.every((x) => x.group === "full"));
  assert.ok(r.some((x) => x.label === "AH Home -0.50" && x.open === 1 && x.now === 1.08));
  assert.ok(r.some((x) => x.label === "AH Away +0.50"));
  const moved = fullMovement(open, { ...now, handicap: -0.25, overunder: 2.75 });
  assert.ok(moved.some((x) => x.label === "AH line (home)" && x.open === -0.5 && x.now === -0.25));
  assert.ok(moved.some((x) => x.label === "O/U line"));
});

test("smart money: so voi keo mo GD1 + chan doi dong chinh (Torino-Cagliari 20/12 that: -0.5@2.13 sang -0.25@1.82 la cung muc gia, khong phai nghieng ve khach)", async () => {
  const { openPointOf } = await import("../src/pipeline/openPoint.ts");
  const open = openPointOf({ handicap_opening: -0.25, odds_home_opening: 0.84, odds_away_opening: 1.11, odds_1x2_home_opening: 2.16, odds_1x2_draw_opening: 3.2, odds_1x2_away_opening: 3.57 })!;
  assert.ok(Math.abs(open.oddsHome! - 1.84) < 1e-9 && Math.abs(open.oddsAway! - 2.11) < 1e-9);
  const P = (h: number, oh: number, oa: number, p: number) => ({ handicap: h, oddsHome: oh, oddsAway: oa, homeProb: p });
  const t3h = P(-0.5, 2.13, 1.81, 0.44624), t2h = P(-0.25, 1.82, 2.13, 0.44005);
  const m = movement(t3h, t2h, "UNKNOWN", open);
  assert.equal(m.towards, null, "khong dung de loc Tang 2");
  assert.equal(m.confidence, "NONE"); assert.equal(m.smartMoney, "On dinh");
  // chap nhich 1 nac CUNG xac suat 1X2 cung chieu tu 1 diem % thi van la dich chuyen that
  const real = movement(P(-0.5, 1.9, 1.95, 0.5), P(-0.25, 1.9, 1.95, 0.485), "UNKNOWN", null);
  assert.equal(real.towards, null); assert.match(real.smartMoney, /BIEN DONG NHE.*khach/); // chua co keo mo, chua du manh
});

test("smart money: cung chieu keo mo moi CONFIRMED; nguoc chieu thi CONFLICT; tien that nguoc gia thi huy ket luan", () => {
  const P = (h: number | null, p: number | null) => ({ handicap: h, oddsHome: 1.9, oddsAway: 1.95, homeProb: p });
  const open = P(-0.5, 0.55);
  const same = movement(P(-1, 0.6), P(-1.5, 0.64), "UNKNOWN", open);
  assert.equal(same.confidence, "CONFIRMED"); assert.equal(same.towards, "home"); assert.equal(same.smartMoney, "[BIEN DONG] Nghieng ve nha");
  const trend = movement(null, P(-1.5, 0.62), "UNKNOWN", open);
  assert.equal(trend.confidence, "TREND"); assert.equal(trend.towards, "home");
  const opp = movement(P(-1.5, 0.62), P(-1, 0.58), "UNKNOWN", open);
  assert.equal(opp.confidence, "CONFLICT"); assert.equal(opp.towards, null);
  const flow = { source: "t", cur: { total: 200000, home: 0.30, draw: 0.2, away: 0.5 }, prev: { total: 150000, home: 0.45, draw: 0.2, away: 0.35 } };
  const f = movement(P(-1, 0.6), P(-1.5, 0.64), "UNKNOWN", open, flow);
  assert.equal(f.flowDir, "away"); assert.equal(f.confidence, "CONFLICT"); assert.equal(f.towards, null);
  const small = movement(P(-1, 0.6), P(-1.5, 0.64), "UNKNOWN", open, { ...flow, cur: { ...flow.cur, total: 1000 } });
  assert.equal(small.flowUsed, false); assert.equal(small.confidence, "CONFIRMED");
});

test("moneyway: chuan hoa ty le, bo dong khong cong len 100%", async () => {
  const { normalizePct } = await import("../src/providers/moneyway.ts");
  assert.deepEqual(normalizePct(50, 30, 20), { home: 0.5, draw: 0.3, away: 0.2 });
  assert.deepEqual(normalizePct(0.5, 0.3, 0.2), { home: 0.5, draw: 0.3, away: 0.2 });
  assert.equal(normalizePct(60, 30, 20), null); assert.equal(normalizePct(NaN, 1, 1), null);
});

test("dong tien: tap trung >80% + pp; cua thang thap can pp >= +15; tien + ha gia an cung cua = dong thuan; bay co tien that", () => {
  const P = (h: number | null, oh: number, oa: number, p: number, ap: number) => ({ handicap: h, oddsHome: oh, oddsAway: oa, homeProb: p, awayProb: ap });
  const F = (total: number, home: number, away: number, prevHome?: number, prevAway?: number, prevTotal = 150000) =>
    ({ source: "t", cur: { total, home, draw: 1 - home - away, away }, prev: prevHome === undefined ? null : { total: prevTotal, home: prevHome, draw: 1 - prevHome - (prevAway ?? 0), away: prevAway ?? 0 } });
  // 1) 85% vao nha, xac suat ngam dinh 0.50 (pp +35): tap trung that
  assert.equal(flowDirection(F(200000, 0.85, 0.05), P(-0.5, 1.9, 1.95, 0.5, 0.25)), "home");
  // 2) cua thang thap (xs 0.78): 85% la tu nhien (pp +7 < +15) => khong tinh
  assert.equal(flowDirection(F(200000, 0.85, 0.05), P(-1.5, 1.9, 1.95, 0.78, 0.08)), null);
  // 3) tong khop thap hon 100.000 => bo
  assert.equal(flowDirection(F(80000, 0.9, 0.05), P(-0.5, 1.9, 1.95, 0.5, 0.25)), null);
  // 4) chua biet xac suat ngam dinh thi khong dung cach tap trung
  assert.equal(flowDirection(F(200000, 0.9, 0.05), null), null);
  // 5) tien nha + nha cai ha gia an cua nha (0.95 -> 0.82 cung dong): dong thuan => CONFIRMED du gia chua nhich xac suat
  const dt = movement(P(-0.5, 1.95, 1.9, 0.5, 0.25), P(-0.5, 1.82, 2.03, 0.505, 0.25), "UNKNOWN", null, F(200000, 0.85, 0.05));
  assert.equal(dt.juiceDrop, "home"); assert.equal(dt.confidence, "CONFIRMED"); assert.equal(dt.towards, "home");
  // 6) mau moi nhu (chap -0.5 -> -0.25, gia cua tren +0.06) + tien that dan vao cua tren => trapFlow
  const bay = movement(P(-0.5, 1.9, 1.95, 0.5, 0.25), P(-0.25, 1.97, 1.88, 0.5, 0.25), "NONE", null, F(200000, 0.85, 0.05));
  assert.equal(bay.pattern, true); assert.equal(bay.trapped, true); assert.equal(bay.trapFlow, true);
});
