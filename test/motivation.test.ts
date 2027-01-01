// Cong thuc 6 (dong luc boi canh) + R5 bay odds co cong luc luong. Du lieu tong hop, khong phai phan hoi that.
import { test } from "node:test";
import assert from "node:assert/strict";
import { motivationDetail, motivationFactor, motivationGapWeight, motivationSeasonEligible } from "../engine/index.ts";
import { analyseTeam, applyMotivation, computeMotivation, latestResults, roundResults, raceLines, standingsFromFixtures } from "../src/pipeline/motivationTrigger.ts";
import { diffForce, injuryKeys, movement, TRAP_EXPLAINED, TRAP_LABEL } from "../src/pipeline/oddsAnalysis.ts";
import { runTracking } from "../src/pipeline/tracking.ts";
import { ApiFootball, normalizeInjuries } from "./legacySource.ts";
import type { FixtureRow, StandingRow } from "../src/repo.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";
import { bookFull, fakeApiFootball } from "./fakeApiFootball.ts";
import type { FxDef } from "./fakeApiFootball.ts";

const base = { racingForTop: true, topRivalLost: true, relegationBattle: false, bottomRivalWon: false, pointsGapToTarget: 2, played: 20, totalMatches: 38 };

test("CT6: cach muc tieu <= 3 diem thi bat day du 1.15 (top) / 1.20 (tru hang)", () => {
  assert.equal(motivationFactor(base), 1.15);
  assert.equal(motivationFactor({ ...base, racingForTop: false, topRivalLost: false, relegationBattle: true, bottomRivalWon: true }), 1.2);
  assert.equal(motivationFactor({ ...base, pointsGapToTarget: 3 }), 1.15);
});

test("CT6: xa hon 3 diem van tinh (giam dan) neu con voi toi; het hy vong hoac het tran thi khong", () => {
  assert.equal(motivationFactor({ ...base, pointsGapToTarget: 6 }), 1.1);                       // trong so 1 - 3/9
  assert.equal(motivationFactor({ ...base, pointsGapToTarget: 7 }), 1.083);
  assert.equal(motivationFactor({ ...base, pointsGapToTarget: 12 }), 1, "qua 12 diem thi het");
  assert.equal(motivationFactor({ ...base, pointsGapToTarget: 7, played: 36 }), 1, "con 2 tran = toi da 6 diem: 7 diem la het hy vong");
  assert.equal(motivationFactor({ ...base, pointsGapToTarget: 6, played: 36 }), 1.1, "con 2 tran, 6 diem: con voi toi");
  assert.equal(motivationGapWeight(5, 20, 38) > motivationGapWeight(8, 20, 38), true);
});

test("CT6: mua giai du dieu kien (so tran) va phai co doi thu say chan / thang", () => {
  assert.equal(motivationSeasonEligible(9, 38), false, "38 tran: can it nhat 10");
  assert.equal(motivationSeasonEligible(10, 38), true);
  assert.equal(motivationSeasonEligible(3, 8), false, "league phase cup: it nhat 4/8");
  assert.equal(motivationSeasonEligible(4, 8), true);
  assert.equal(motivationSeasonEligible(38, 38), false, "het mua");
  assert.equal(motivationFactor({ ...base, played: 5 }), 1);
  assert.equal(motivationFactor({ ...base, topRivalLost: false }), 1, "doi thu khong say chan");
  assert.equal(motivationDetail({ ...base, topRivalLost: false }).kind, null);
});

test("CT6: moc xep hang theo giai (EPL, Bundesliga co playoff, league phase cup)", () => {
  assert.deepEqual(raceLines("EPL", null), { top: [1, 4], safe: 17, total: 38, cup: false, teams: 20 });
  assert.deepEqual(raceLines("BUNDESLIGA", null), { top: [1, 4], safe: 15, total: 34, cup: false, teams: 18 });
  assert.deepEqual(raceLines("C1", null), { top: [8], safe: 24, total: 8, cup: true, teams: 36 });
  assert.equal(raceLines("C2", null).total, 8);
  assert.equal(raceLines("C3", null).total, 6, "Conference League chi co 6 tran league phase");
  assert.equal(raceLines("XYZ", null).total, 0);
});

const fx = (id: string, h: string, a: string, gh: number | null, ga: number | null, iso: string, status = "FT", provider = "apifootball"): FixtureRow => ({
  provider, provider_fixture_id: id, league_code: "EPL", season: "2026", kickoff_utc: iso, status, home_name: h, away_name: a, home_club_id: h, away_club_id: a, goals_home: gh, goals_away: ga });

test("bang xep hang tu ket qua: diem, hieu so, loai ban trung giua cac nguon", () => {
  const rows = standingsFromFixtures([
    fx("1", "a", "b", 2, 0, "2026-11-01T15:00:00Z"), fx("1", "a", "b", 2, 0, "2026-11-01T15:00:00Z", "FT", "livescore"),
    fx("2", "b", "c", 1, 1, "2026-11-08T15:00:00Z"), fx("3", "c", "a", 0, 1, "2026-11-15T15:00:00Z"), fx("4", "a", "c", null, null, "2026-12-20T15:00:00Z", "NS"),
  ]);
  assert.deepEqual(rows.map((r) => [r.team_id, r.position, r.played, r.points, r.goal_diff]), [["a", 1, 2, 6, 3], ["c", 2, 2, 1, -1], ["b", 3, 2, 1, -2]]);
});

test("ket qua gan nhat: chi tran da xong trong 72 gio truoc", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const m = latestResults([
    fx("1", "a", "b", 0, 0, "2026-12-05T15:00:00Z"), fx("2", "a", "c", 3, 0, "2026-12-01T15:00:00Z"),
    fx("3", "d", "e", 2, 1, "2026-12-06T10:00:00Z"), fx("4", "f", "g", null, null, "2026-12-06T11:00:00Z", "NS"),
  ], now);
  assert.equal(m.get("a")!.res, "D"); assert.equal(m.get("b")!.res, "D");
  assert.equal(m.get("c"), undefined, "qua 72 gio");
  assert.equal(m.get("d")!.res, "W"); assert.equal(m.get("e")!.res, "L");
  assert.equal(m.has("f"), false);
});

/** Bang 20 doi: t01..t20, diem giam dan. */
const table = (pts: number[], played = 20): StandingRow[] => pts.map((p, i) => ({ team_id: `t${String(i + 1).padStart(2, "0")}`, position: i + 1, played, points: p, goal_diff: 0, updated_at: null }));
const PTS = [44, 42, 40, 38, 36, 33, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 18, 15, 10];

test("CT6 dua top: doi thu canh tranh say chan (hoa/thua) => 1.15; doi thu thang thi khong", () => {
  const rows = table(PTS), L = raceLines("EPL", null);
  const draw = new Map([["t01", { res: "D" as const, date: "2026-12-05T15:00:00Z" }]]);
  const a = analyseTeam(rows, "t02", "t15", L, draw)!;      // doi 2, cach dau 2 diem
  assert.equal(a.kind, "top"); assert.equal(a.factor, 1.15); assert.equal(a.gap, 2);
  assert.deepEqual(a.rivals.map((r) => r.team), ["t01"]);
  const won = new Map([["t01", { res: "W" as const, date: "2026-12-05T15:00:00Z" }]]);
  assert.equal(analyseTeam(rows.map((r) => (r.team_id === "t02" ? r : { ...r, played: 21 })), "t02", "t15", L, won)!.factor, 1);
  assert.equal(analyseTeam(rows.map((r) => (r.team_id === "t02" ? r : { ...r, played: 21 })), "t02", "t01", L, new Map([["t01", draw.get("t01")!]]))!.factor, 1, "doi thu truc tiep cua tran nay khong tinh la 'say chan'");
});

test("CT6 dua tru hang: doi thu nhom duoi thang => 1.20", () => {
  const rows = table(PTS), L = raceLines("EPL", null);
  const won = new Map([["t17", { res: "W" as const, date: "2026-12-05T15:00:00Z" }]]);
  const a = analyseTeam(rows, "t18", "t05", L, won)!;        // doi 18, cach nhom an toan (hang 17) 2 diem
  assert.equal(a.kind, "relegation"); assert.equal(a.factor, 1.2); assert.equal(a.line, 17);
  const lost = new Map([["t17", { res: "L" as const, date: "2026-12-05T15:00:00Z" }]]);
  assert.equal(analyseTeam(rows.map((r) => (r.team_id === "t18" ? r : { ...r, played: 21 })), "t18", "t05", L, lost)!.factor, 1);
  // giua bang, khong dua gi
  assert.equal(analyseTeam(rows, "t10", "t05", L, won)!.factor, 1);
});

test("CT6 league phase cup: top 8 va nguong bi loai o hang 24, chi 8 tran", () => {
  const pts = Array.from({ length: 36 }, (_, i) => 18 - Math.floor(i / 2));
  const rows = table(pts, 6), L = raceLines("C1", null);
  const draw = new Map([["t07", { res: "D" as const, date: "2026-12-05T20:00:00Z" }]]);
  const a = analyseTeam(rows, "t09", "t30", L, draw)!;       // hang 9, cach top 8 it diem
  assert.equal(a.kind, "top"); assert.equal(a.factor, 1.15);
  assert.equal(analyseTeam(table(pts, 3), "t09", "t30", L, draw)!.factor, 1, "chua du 4/8 tran");
});

const clubRows = (pts: Record<string, number>, played = 20): StandingRow[] =>
  Object.entries(pts).sort((x, y) => y[1] - x[1]).map(([team_id, points], i) => ({ team_id, position: i + 1, played, points, goal_diff: 0, updated_at: "2026-12-06T09:00:00Z" }));

test("computeMotivation: doc bang Supabase, thieu bang thi ghi thieu, bang cu hon tran vua xong thi tinh lai", async () => {
  const now = new Date("2026-12-06T12:10:00Z");
  const mk = (repo: MemoryRepo) => computeMotivation({ repo, now, season: "2026", providerName: "apifootball" }, { match_id: "20261206_EPL_arsenal_everton", league_code: "EPL", kickoff_time_gmt7: "x", home_team: "Arsenal", away_team: "Everton" });
  const empty = new MemoryRepo(CLUBS);
  assert.equal((await mk(empty)).status, "THIEU_DU_LIEU");

  const repo = new MemoryRepo(CLUBS);
  repo.savedStandings.set("EPL|2026", [...clubRows({ liverpool: 44, arsenal: 42, "manchester-city": 40, chelsea: 38, "manchester-united": 36, everton: 25 }), ...Array.from({ length: 14 }, (_, i) => ({ team_id: `x${i}`, position: 7 + i + (i >= 5 ? 1 : 0), played: 20, points: 24 - i, goal_diff: 0, updated_at: "2026-12-06T09:00:00Z" }))]);
  repo.upsertFixtures([fx("9", "liverpool", "fulham", 1, 1, "2026-12-05T15:00:00Z")]);
  const r = await mk(repo);
  assert.equal(r.status, "OK"); assert.equal(r.source, "league_standings");
  assert.equal(r.home!.factor, 1.15, JSON.stringify(r.home));
  assert.equal(r.away!.factor, 1);
  assert.deepEqual(applyMotivation({ h: 2, a: 1 }, r), { h: 2 * 1.15, a: 1 });

  // Bang da luu cu hon tran vua xong, nhung fixtures_cache khong du ca giai de tinh lai: giu bang da luu, ghi chu la co the cu.
  const stale = new MemoryRepo(CLUBS);
  stale.savedStandings.set("EPL|2026", clubRows({ liverpool: 44, arsenal: 42, "manchester-city": 40, chelsea: 38, "manchester-united": 36, everton: 25 }).map((x) => ({ ...x, updated_at: "2026-12-05T10:00:00Z" })));
  stale.upsertFixtures([fx("9", "liverpool", "fulham", 1, 1, "2026-12-05T15:00:00Z")]);
  const s = await mk(stale);
  assert.equal(s.source, "league_standings"); assert.match(s.note, /co the cu/);

  // Giai 3 doi (cau hinh rieng): fixtures_cache du ca giai thi tinh lai thay cho bang cu.
  const tiny = new MemoryRepo(CLUBS);
  tiny.leagueCfgs.set("EPL", { league_code: "EPL", team_count: 3, direct_relegation: 0, relegation_playoff: 0, is_cup: false, league_phase_teams: null });
  tiny.savedStandings.set("EPL|2026", clubRows({ liverpool: 9, arsenal: 6 }).map((x) => ({ ...x, updated_at: "2026-12-01T10:00:00Z" })));
  tiny.upsertFixtures([fx("1", "arsenal", "everton", 2, 0, "2026-12-05T15:00:00Z"), fx("2", "everton", "liverpool", 1, 1, "2026-11-20T15:00:00Z"), fx("3", "liverpool", "arsenal", 0, 0, "2026-11-10T15:00:00Z")]);
  const t = await mk(tiny);
  assert.equal(t.source, "fixtures_cache"); assert.match(t.note, /tinh lai/);
});

test("R5: chi dan [BAY ODDS NHA CAI] khi luc luong khong doi; doi luc luong thi khong dan", () => {
  const P = (h: number, oh: number, oa: number) => ({ handicap: h, oddsHome: oh, oddsAway: oa, homeProb: 0.6 });
  const prev = P(-1, 1.9, 1.95), cur = P(-0.75, 2.0, 1.9);
  assert.equal(movement(prev, cur, "NONE").trap, TRAP_LABEL);
  assert.equal(movement(prev, cur, "UNKNOWN").trap, TRAP_LABEL, "chua kiem duoc luc luong: van dan (an toan)");
  assert.equal(movement(prev, cur).trapped, true, "mac dinh UNKNOWN");
  const changed = movement(prev, cur, "CHANGED");
  assert.equal(changed.trapped, false); assert.equal(changed.trap, TRAP_EXPLAINED); assert.equal(changed.upper, null); assert.equal(changed.pattern, true);
  assert.match(changed.trap, /^Khong phat hien/, "giao dien coi la khong co bay");
});

test("luc luong: so danh sach vang mat hai moc; thieu mot moc thi UNKNOWN", () => {
  assert.deepEqual(normalizeInjuries([{ player: { id: 1, name: "A", type: "Missing Fixture" }, team: { name: "T" } }, { player: { name: "B" } }, { team: { name: "T" } }] as never),
    [{ playerId: "1", playerName: "A", teamName: "T", type: "Missing Fixture" }]);
  const k1 = injuryKeys([{ playerId: "1", playerName: "A", teamName: "T", type: null }]);
  const k2 = injuryKeys([{ playerId: "1", playerName: "A", teamName: "T", type: null }, { playerId: null, playerName: "Bob", teamName: "U", type: null }]);
  assert.equal(diffForce(k1, k1).state, "NONE");
  const d = diffForce(k1, k2); assert.equal(d.state, "CHANGED"); assert.deepEqual(d.added, ["U|Bob"]);
  assert.equal(diffForce(null, k2).state, "UNKNOWN"); assert.equal(diffForce(k1, null).state, "UNKNOWN");
  assert.equal(diffForce([], []).state, "NONE", "da kiem va khong ai vang");
});

// ---------------------------------------------------------------- GD2 tron ven
const FX: FxDef[] = [{ id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T15:00:00+00:00" }];
const ID = "20261206_EPL_arsenal_everton";
const seed = (repo: MemoryRepo) => repo.baselines.set(ID, { match_id: ID, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", league_name: "Premier League", match_title: "Arsenal vs Everton",
  home_team: "Arsenal", away_team: "Everton", poisson_home_win_prob: 70, poisson_draw_prob: 20, poisson_away_win_prob: 10, xg_source: "goals_based", xg_home_baseline: 2.4, xg_away_baseline: 0.7 });
const T_A = new Date("2026-12-06T12:10:00Z"), T_B = new Date("2026-12-06T13:10:00Z");
const B1 = [bookFull("A", ["1.60", "4.00", "5.50"], -1, "1.90", "1.95"), bookFull("B", ["1.62", "3.90", "5.40"], -1, "1.92", "1.93")];
const B2 = [bookFull("A", ["1.60", "4.00", "5.50"], -0.75, "2.05", "1.85"), bookFull("B", ["1.62", "3.90", "5.40"], -0.75, "2.03", "1.87")];
const inj = (id: number, name: string, team: string) => ({ player: { id, name, type: "Missing Fixture" }, team: { name: team } });
const standings = () => clubRows({ liverpool: 44, arsenal: 42, "manchester-city": 40, chelsea: 38, "manchester-united": 36, everton: 25 });

test("GD2: he so dong luc nhan vao xG truoc khi tinh Edge, ghi vao tracking_payload", async () => {
  const withMot = new MemoryRepo(CLUBS); seed(withMot);
  withMot.savedStandings.set("EPL|2026", standings());
  await withMot.upsertFixtures([fx("9", "liverpool", "fulham", 1, 1, "2026-12-05T15:00:00Z")]);
  const plain = new MemoryRepo(CLUBS); seed(plain);
  const mk = () => new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: { 7001: B1 } }).fetch);
  await runTracking({ repo: withMot, odds: mk(), now: T_A, season: "2026" });
  await runTracking({ repo: plain, odds: mk(), now: T_A, season: "2026" });
  const pm = withMot.tracking.get(ID)!.tracking_payload as { motivation: { status: string; home: { factor: number } }; lambda_before: { h: number }; lambda_after: { h: number; a: number } };
  assert.equal(pm.motivation.status, "OK"); assert.equal(pm.motivation.home.factor, 1.15);
  assert.ok(Math.abs(pm.lambda_after.h - 2.4 * 1.15) < 1e-9); assert.equal(pm.lambda_before.h, 2.4);
  const pp = plain.tracking.get(ID)!.tracking_payload as { motivation: { status: string }; lambda_after: { h: number } };
  assert.equal(pp.motivation.status, "THIEU_DU_LIEU"); assert.equal(pp.lambda_after.h, 2.4, "thieu bang thi giu nguyen xG, khong bia");
  assert.notEqual(withMot.tracking.get(ID)!.expected_edge_current, plain.tracking.get(ID)!.expected_edge_current);
});

test("GD2: bay odds bi huy khi luc luong doi giua T-3h va T-2h, van dan khi khong doi", async () => {
  const run = async (injB: unknown[]) => {
    const repo = new MemoryRepo(CLUBS); seed(repo);
    const a = fakeApiFootball({ fixtures: FX, books: { 7001: B1 }, injuries: { 7001: [inj(1, "Saka", "Arsenal")] } });
    await runTracking({ repo, odds: new ApiFootball("k", a.fetch), now: T_A, season: "2026" });
    repo.clock = T_A;
    const b = fakeApiFootball({ fixtures: FX, books: { 7001: B2 }, injuries: { 7001: injB } });
    await runTracking({ repo, odds: new ApiFootball("k", b.fetch), now: T_B, season: "2026" });
    return repo;
  };
  const same = await run([inj(1, "Saka", "Arsenal")]);
  assert.equal(same.tracking.get(ID)!.trap_odds_warning, TRAP_LABEL);
  assert.equal((same.tracking.get(ID)!.tracking_payload as { force: { state: string } }).force.state, "NONE");
  const changed = await run([inj(1, "Saka", "Arsenal"), inj(2, "Odegaard", "Arsenal")]);
  assert.equal(changed.tracking.get(ID)!.trap_odds_warning, TRAP_EXPLAINED);
  const p = changed.tracking.get(ID)!.tracking_payload as { force: { state: string; added: string[] }; trap_pattern: boolean; trap_upper: string | null };
  assert.equal(p.force.state, "CHANGED"); assert.deepEqual(p.force.added, ["Arsenal|2"]); assert.equal(p.trap_pattern, true); assert.equal(p.trap_upper, null);
  assert.ok(!changed.errors.some((e) => e.code === "E-04"), "khong ghi loi E-04 khi biet co thay doi luc luong");

  // nguon khong co danh sach vang mat: UNKNOWN, van dan nhan
  const repo = new MemoryRepo(CLUBS); seed(repo);
  await runTracking({ repo, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: { 7001: B1 } }).fetch), now: T_A, season: "2026" });
  await runTracking({ repo, odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: { 7001: B2 } }).fetch), now: T_B, season: "2026" });
  assert.equal(repo.tracking.get(ID)!.trap_odds_warning, TRAP_LABEL);
  assert.equal((repo.tracking.get(ID)!.tracking_payload as { force: { state: string; checked: boolean } }).force.state, "UNKNOWN");
});

test("CT6 theo vong: da som (doi thu chua da) duoc cong; doi thu da da vong nay va thang het thi khong", () => {
  const L = raceLines("EPL", null), none = new Map<string, { res: "W"; date: string }>();
  assert.equal(analyseTeam(table(PTS), "t02", "t15", L, none)!.factor, 1.15);
  const played = table(PTS).map((r) => (r.team_id === "t02" ? r : { ...r, played: 21 }));
  const won = new Map(played.map((r) => [r.team_id, { res: "W" as const, date: "2026-12-05T15:00:00Z" }]));
  assert.equal(analyseTeam(played, "t02", "t15", L, won)!.factor, 1);
});

test("CT6 so vong: lay ket qua vong N/N-1 du cach hon 72 gio, bo vong cu hon", () => {
  const rounds = new Map([["a|b", 18], ["c|d", 17], ["e|f", 19]]);
  const r = roundResults([fx("1", "a", "b", 1, 1, "2026-12-20T15:00:00Z"), fx("2", "c", "d", 0, 0, "2026-12-28T15:00:00Z"), fx("3", "e", "f", 2, 0, "2027-01-01T15:00:00Z")], rounds, 19, new Date("2027-01-01T20:00:00Z"));
  assert.equal(r.results.get("a")!.res, "D"); assert.equal(r.results.has("c"), false);
  assert.deepEqual([...r.played].sort(), ["e", "f"]);
});

test("CT6 so vong: computeMotivation dung fixture_rounds, tran doi thu vong truoc cach 74 gio van tinh", async () => {
  const repo = new MemoryRepo(CLUBS);
  repo.savedStandings.set("EPL|2026", clubRows({ liverpool: 44, arsenal: 42, "manchester-city": 40, chelsea: 38, "manchester-united": 36, everton: 25 }, 18));
  repo.upsertFixtures([fx("9", "liverpool", "chelsea", 1, 1, "2026-12-03T10:00:00Z")]);
  repo.rounds.push({ league_code: "EPL", season: "2026", home_club_id: "liverpool", away_club_id: "chelsea", matchday: 18 }, { league_code: "EPL", season: "2026", home_club_id: "arsenal", away_club_id: "everton", matchday: 19 });
  const r = await computeMotivation({ repo, now: new Date("2026-12-06T12:10:00Z"), season: "2026", providerName: "apifootball" }, { match_id: "20261206_EPL_arsenal_everton", league_code: "EPL", kickoff_time_gmt7: "x", home_team: "Arsenal", away_team: "Everton" });
  assert.equal(r.home!.factor, 1.15);
  assert.ok(r.home!.rivals.some((x) => x.team === "liverpool" && x.res === "D"), JSON.stringify(r.home));
});
