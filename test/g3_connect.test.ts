// Kiểm thử phần GĐ3 vừa nối: WPF (CT9), TSS (CT8), SP_Edge (CT5), lỗi phòng ngự (CT4) và Circuit Breaker T-15p.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFootball } from "./legacySource.ts";
import { backsOfCode, evaluateBreaker, evaluateMatch, runLockin } from "../src/pipeline/lockin.ts";
import { parseDefErrors, parseSetPiece, parseWeather } from "../src/pipeline/g3inputs.ts";
import { assignTiers, styleMatchup, styleTags, tierStakes, WPF, wpf } from "../engine/index.ts";
import type { Candidate } from "../engine/index.ts";
import type { LockinRow, MinuteRow } from "../src/repo.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";
import { bookFull, fakeApiFootball } from "./fakeApiFootball.ts";
import type { FxDef } from "./fakeApiFootball.ts";

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("WPF theo cong thuc: mua 0.10, tuyet 0.15, san xau 0.05, cong don", () => {
  close(wpf({ rain: false, snow: false, badPitch: false }), 1);
  close(wpf({ rain: true, snow: false, badPitch: false }), 0.9);
  close(wpf({ rain: false, snow: true, badPitch: false }), 0.85);
  close(wpf({ rain: false, snow: false, badPitch: true }), 0.95, 1e-9);
  close(wpf({ rain: true, snow: false, badPitch: true }), 0.85);
  close(WPF.BAD_PITCH, 0.95);
  assert.deepEqual(parseWeather("RAIN,BAD_PITCH"), { rain: true, snow: false, badPitch: true });
  assert.deepEqual(parseWeather("Mưa lớn"), { rain: true, snow: false, badPitch: false });
  assert.deepEqual(parseWeather("NORMAL"), { rain: false, snow: false, badPitch: false });
  assert.equal(parseWeather(null), null); assert.equal(parseWeather(""), null);
});

test("doc dau vao baseline: thieu thi null, khong dien thay", () => {
  assert.equal(parseDefErrors(null), null);
  assert.deepEqual(parseDefErrors({ home: 2, away: { errors: 1 } }), { home: 2, away: 1 });
  assert.equal(parseSetPiece({ home: { att: 0.4, xga: 0.3 } }), null, "thieu mot doi thi khong tinh SP_Edge");
  assert.deepEqual(parseSetPiece({ home: { att: 0.4, xga: 0.3 }, away: { att: 0.2, xga: 0.5 } }), { home: { att: 0.4, xga: 0.3 }, away: { att: 0.2, xga: 0.5 } });
});

test("TSS: nhan phong cach tu style_note va xoay he so theo doi ep / giu bong", () => {
  assert.deepEqual(styleTags("Positional Play, High Pressing, Inverted Fullback"), ["pressing", "possession"]);
  assert.deepEqual(styleTags("Low Block kiên cố, Không chiến bóng bổng, Phản công biên"), ["lowblock", "counter"]);
  assert.equal(styleTags(null), null);
  const pl = styleMatchup(styleTags("High Pressing vũ lực")!, styleTags("Low Block kiên cố")!);
  assert.equal(pl.matchup, "pressing_vs_lowblock"); close(pl.home, 1.05); close(pl.away, 0.95);
  const swapped = styleMatchup(styleTags("Low Block kiên cố")!, styleTags("High Pressing vũ lực")!);
  close(swapped.home, 0.95); close(swapped.away, 1.05);
  const pc = styleMatchup(styleTags("Kiểm soát bóng")!, styleTags("Phản công nhanh")!);
  assert.equal(pc.matchup, "possession_vs_counter"); close(pc.home, 0.95); close(pc.away, 1.08);
  assert.equal(styleMatchup(styleTags("Pressing cao")!, styleTags("Pressing cao")!).matchup, "neutral");
});

// ---------------------------------------------------------------- evaluateMatch với các đầu vào mới
const P = (id: number, pos: string, grid: string) => ({ id: String(id), name: `P${id}`, pos, grid });
const XI = [P(100, "G", "1:1"), P(101, "D", "2:1"), P(102, "D", "2:2"), P(103, "D", "2:3"), P(104, "D", "2:4"), P(105, "M", "3:1"), P(106, "M", "3:2"), P(107, "M", "3:3"), P(108, "M", "3:4"), P(109, "F", "4:1"), P(110, "F", "4:2")];
const side = (starters: typeof XI) => ({ teamName: "T", formation: "4-4-2", coach: null, starters, subs: [] });
const CONS = { books: 2, handicap: -1, oddsHome: 1.9, oddsAway: 1.95, overunder: 2.5, oddsOver: 1.9, oddsUnder: 1.95, probs: { home: 0.58, draw: 0.24, away: 0.18 }, x12Odds: { home: 1.7, draw: 3.8, away: 5 }, perBookHomeProb: [0.58, 0.58] };
const baseB = { match_id: "20261206_EPL_arsenal_everton", kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", home_team: "A", away_team: "B", match_title: "A vs B", xg_source: "xg_real", xg_home_baseline: 2.0, xg_away_baseline: 1.0 };
const mkEval = (extra: Record<string, unknown> = {}, o: Record<string, unknown> = {}) => evaluateMatch({
  b: { ...baseB, ...extra }, lineups: { home: side(XI), away: side(XI) }, consensus: CONS, tracking: null, homeClub: "arsenal", awayClub: "everton",
  log: [], kickoff: new Date("2026-12-06T15:00:00Z"), stakes: tierStakes(0), d6: { home: false, away: false }, ...o,
} as never);
const lam = (r: ReturnType<typeof evaluateMatch>) => (r.fields.lockin_payload as { lambda_after: { h: number; a: number } }).lambda_after;
const pay = (r: ReturnType<typeof evaluateMatch>) => r.fields.lockin_payload as Record<string, unknown>;

test("evaluateMatch: khong co dau vao moi thi xG nguyen va ghi ro cai gi thieu", () => {
  const r = mkEval();
  close(lam(r).h, 2.0); close(lam(r).a, 1.0);
  const miss = (pay(r).inputs_missing as string[]).join(" | ");
  assert.match(miss, /WPF/); assert.match(miss, /TSS/); assert.match(miss, /SP_Edge/); assert.match(miss, /Cong thuc 4/);
});

test("evaluateMatch: WPF nhan ca hai xG; TSS xoay he so; SP_Edge cong tru xG; loi phong ngu cong xG cho doi thu", () => {
  const w = mkEval({ weather_pitch_condition: "RAIN,BAD_PITCH" });
  close(lam(w).h, 2.0 * 0.85); close(lam(w).a, 1.0 * 0.85); close(pay(w).wpf as number, 0.85);
  const t = mkEval({}, { styles: { home: "High Pressing", away: "Low Block kiên cố" } });
  close(lam(t).h, 2.0 * 1.05); close(lam(t).a, 1.0 * 0.95);
  assert.match(String(t.fields.tactical_synergy_note), /ep cao/);
  const sp = mkEval({ setpiece_xg_xga_stat: { home: { att: 0.6, xga: 0.2 }, away: { att: 0.2, xga: 0.4 } } });
  close(pay(sp).sp_edge as number, 0.6); close(lam(sp).h, 2.0 + 0.15); close(lam(sp).a, 1.0 - 0.15);
  const df = mkEval({ defensive_errors_stat: { home: 2, away: 0 } });
  close(lam(df).a, 1.0 + 0.08); close(lam(df).h, 2.0);
  assert.ok((pay(df).inputs_missing as string[]).some((m) => /Loi pham then chot/.test(m)));
});

function fullLog(club: string, fouls: number): MinuteRow[] {
  const rows: MinuteRow[] = [];
  for (let m = 0; m < 5; m++) for (let i = 0; i < 11; i++) rows.push({ match_ref: `m${m}`, match_date: `2026-12-0${5 - m}`, club_id: club, player_id: `af:${100 + i}`, player_name: `P${100 + i}`, minutes_played: 90,
    competition_kind: "domestic_league", is_starter: true, rating: 7, pos: "M", role: i === 0 ? "GK" : i <= 4 ? (i === 1 || i === 4 ? "FB" : "CB") : i <= 8 ? "CM" : "ST", fouls: i === 2 ? fouls : 1, yellow_cards: 0, red_cards: 0, source: "x" });
  return rows;
}

test("evaluateMatch: loi pham then chot > 2.0 cong 0.05; SP_Edge >= 0.30 + doi phuong vang CB chi DANH DAU XEM XET, khong tu mo lenh", () => {
  const log = [...fullLog("arsenal", 3), ...fullLog("everton", 1)];
  const r = mkEval({ defensive_errors_stat: { home: 0, away: 0 } }, { log });
  close((pay(r).defensive_penalty as { home: number }).home, 0.05);
  close((pay(r).key_fouls_avg as { home: number }).home, 3);

  const awayNoCb = side([XI[0], XI[1], P(150, "D", "2:2"), ...XI.slice(3)]);   // tru cot CB id 102 khong ra san
  const sp = { setpiece_xg_xga_stat: { home: { att: 0.8, xga: 0.2 }, away: { att: 0.2, xga: 0.5 } } };
  const on = mkEval(sp, { log, lineups: { home: side(XI), away: awayNoCb } });
  const rv = pay(on).sp_review as { side: string; corners: string; over_goals: { market_code: string } | null } | null;
  assert.equal(rv?.side, "home"); assert.equal(rv?.over_goals?.market_code, "OU_OVER_2.5"); assert.match(rv!.corners, /THIEU DU LIEU/);
  assert.ok((on.fields.lockin_payload as { labels: string[] }).labels.some((l) => l.startsWith("[SP_EDGE XEM XET]")));
  assert.notEqual((on.fields.tier2_line_odds_stakes as { note?: string } | null)?.note, "mo tu dong do SP_Edge >= 0.30 va doi phuong vang CB", "khong con tu mo lenh");
  assert.equal(pay(mkEval(sp, { log })).sp_review, null, "doi phuong du CB thi khong danh dau");
});

test("E-13: thieu dau vao GD3 thi gan E-13 va nhan THIEU DU LIEU, khong tinh vao muc rui ro; du dau vao thi khong co E-13", () => {
  const miss = mkEval();
  assert.ok((miss.codes as string[]).includes("E-13"));
  assert.ok((miss.labels as string[]).some((l) => l.startsWith("[THIEU DU LIEU - CAN BO SUNG THU CONG]")));
  assert.notEqual(miss.fields.risk_level_label, "HIGH", "chi co E-13 thi khong len HIGH");
  const full = mkEval({ weather_pitch_condition: "NORMAL", defensive_errors_stat: { home: 1, away: 1 }, setpiece_xg_xga_stat: { home: { att: 0.4, xga: 0.3 }, away: { att: 0.3, xga: 0.4 } } },
    { log: [...fullLog("arsenal", 1), ...fullLog("everton", 1)], styles: { home: "Kiểm soát bóng", away: "Kiểm soát bóng" } });
  assert.equal((full.codes as string[]).includes("E-13"), false, JSON.stringify((full.fields.lockin_payload as { inputs_missing: string[] }).inputs_missing));
});

test("assignTiers: da thi truong, moi tang chon keo Edge cao nhat trong cac keo dat Edge VA san odds cua tang do", () => {
  const c = (market: Candidate["market"], selection: Candidate["selection"], pFinal: number, edge: number, backs: Candidate["backs"] = null, odds = 1.9): Candidate =>
    ({ market, selection, line: market === "1X2" ? null : 2.5, odds, pModel: pFinal, pMarket: pFinal - edge, pFinal, edge, backs });
  const ctx = { lineupVerified: true, xgSource: "xg_real", excludeBacks: [], demoteBacks: [], smartMoney: null, stakes: tierStakes(0) } as const;
  const pool = [c("1X2", "HOME", 0.50, 0.09, "home"), c("AH", "HOME", 0.62, 0.035, "home"), c("OU", "OVER", 0.58, 0.025), c("OU", "UNDER", 0.70, 0.01)];
  const r = assignTiers(pool, ctx);
  assert.equal(r.tier1?.market_code, "1X2_HOME", "T1: Edge cao nhat trong cac keo Edge >= 3% va odds >= 1.85");
  assert.equal(r.tier2?.market_code, "AH_HOME_2.5", "T2: Edge cao nhat trong cac keo Edge >= 2%, odds >= 1.75, khac thi truong Tang 1 (1X2)");
  const ex = assignTiers(pool, { ...ctx, excludeCodes: ["1X2_HOME"] });
  assert.equal(ex.tier1?.market_code, "AH_HOME_2.5", "excludeCodes: tim keo KHAC");
});

test("assignTiers: san odds. Cua tren gia 1.29 (Edge dep, win cao) bi loai; T1 can >= 1.85, T2 can >= 1.75", () => {
  const c = (selection: Candidate["selection"], odds: number, edge: number, market: Candidate["market"] = "1X2"): Candidate =>
    ({ market, selection, line: market === "1X2" ? null : 2.5, odds, pModel: 0.8, pMarket: 0.734, pFinal: 0.782, edge, backs: selection === "AWAY" ? "away" : null });
  const ctx = { lineupVerified: true, xgSource: "xg_real", excludeBacks: [], demoteBacks: [], smartMoney: null, stakes: tierStakes(0) } as const;
  const inter = c("AWAY", 1.29, 0.048);
  const only = assignTiers([inter], ctx);
  assert.equal(only.tier1, null); assert.equal(only.tier2, null, "odds 1.29 < 1.75 thi khong ra Tang 2");
  const t2 = assignTiers([inter, c("OVER", 1.80, 0.025, "OU")], ctx);
  assert.equal(t2.tier1, null, "OU 1.80 < 1.85 khong len Tang 1, Edge 2.5% < 3%");
  assert.equal(t2.tier2?.market_code, "OU_OVER_2.5", "Tang 2 nhan kep 1.80 >= 1.75");
  const edge185 = assignTiers([c("OVER", 1.84, 0.05, "OU")], ctx);
  assert.equal(edge185.tier1, null, "1.84 < 1.85 khong len Tang 1"); assert.equal(edge185.tier2?.odds, 1.84);
  assert.equal(assignTiers([c("OVER", 1.85, 0.05, "OU")], ctx).tier1?.odds, 1.85);
});

// ---------------------------------------------------------------- Circuit Breaker
const mkLock = (xgHome: number, xgAway: number, extra: Record<string, unknown> = {}): LockinRow => {
  const r = mkEval({ xg_home_baseline: xgHome, xg_away_baseline: xgAway });
  return { match_id: "m1", execution_status: "FINAL_LOCKED", official_lineup_check: true, ...r.fields, ...extra } as unknown as LockinRow;
};
const swapped = (id: string) => side(XI.map((p) => (p.id === id ? P(150, p.pos, p.grid) : p)));
const pk = (x: unknown) => x as { market_code: string; stake: number; tier: number; note?: string } | null;

test("phanh tran T-15: tru cot nha bi thay => huy lenh Tang 1 va 2, tim keo KHAC dat nguong cua chinh tang do, win cao nhat, khong ung ho doi gay truc", () => {
  const lock = mkLock(3.2, 0.5);
  assert.equal(pk(lock.tier1_line_odds_stakes)?.market_code, "AH_HOME_-1", "1X2 nha 1.70 < san 1.85 nen bi loai; AH Edge cao nhat"); assert.equal(pk(lock.tier2_line_odds_stakes)?.market_code, "OU_OVER_2.5");
  // Gia T-15 moi: dong Tai/Xiu doi 2.5 -> 2.25 va gia Tai len 2.05 nen co keo KHAC (ma khac) de thay the; keo ca hai tang cu da bi huy khong duoc chon lai.
  const fresh = { ...(lock.lockin_payload as { consensus: Record<string, unknown> }).consensus, overunder: 2.25, oddsOver: 2.05, oddsUnder: 1.8 } as never;
  const out = evaluateBreaker({ lock, lineups: { home: swapped("102"), away: side(XI) }, stakes: tierStakes(0), consensus: fresh });
  assert.equal(out.checked, true); assert.deepEqual(out.broken, ["home"]);
  assert.deepEqual(out.removed, [{ side: "home", name: "P102", role: "CB" }]);
  assert.deepEqual(out.cancelled, ["T1 AH_HOME_-1", "T2 OU_OVER_2.5"]);
  const row = out.row!;
  const n1 = pk(row.tier1_line_odds_stakes);
  assert.equal(n1?.market_code, "OU_OVER_2.25"); assert.equal(n1?.stake, 45, "Tang 1 van la 45 Coin"); assert.equal(n1?.tier, 1);
  assert.match(String(n1?.note), /phanh tran/);
  assert.equal(row.tier2_line_odds_stakes, null, "khong co keo thay the dat nguong 2% cho Tang 2 => huy");
  assert.equal(row.execution_status, "FINAL_LOCKED");
  const p = row.lockin_payload as { codes: string[]; parlay_leg: unknown; circuit_breaker: { effect: string; replaced: string[] } };
  assert.ok(p.codes.includes("E-03")); assert.equal(p.parlay_leg, null); assert.equal(p.circuit_breaker.effect, "replaced"); assert.deepEqual(p.circuit_breaker.replaced, ["OU_OVER_2.25"]);
});

test("phanh tran T-15: khong co keo thay the dat nguong thi huy het => CIRCUIT_BREAKER_CANCELLED; thieu du lieu tinh lai cung chi huy", () => {
  const lock = mkLock(3.2, 0.5);
  const noCons = { ...lock, lockin_payload: { ...(lock.lockin_payload as object), consensus: null } } as LockinRow;
  const c = evaluateBreaker({ lock: noCons, lineups: { home: swapped("102"), away: side(XI) }, stakes: tierStakes(0) });
  assert.equal(c.row!.execution_status, "CIRCUIT_BREAKER_CANCELLED"); assert.equal(c.row!.risk_level_label, "NO_SIGNAL");
  assert.equal(c.row!.tier1_line_odds_stakes, null); assert.equal(c.row!.tier2_line_odds_stakes, null);
  assert.equal((c.row!.lockin_payload as { circuit_breaker: { effect: string } }).circuit_breaker.effect, "cancelled");
});

test("phanh tran T-15: thay khong phai tru cot (canh) thi khong phanh; thieu doi hinh thi cho lan sau; Tang 2 van la 35", () => {
  const lock = mkLock(3.2, 0.5);
  const w = evaluateBreaker({ lock, lineups: { home: swapped("105"), away: side(XI) }, stakes: tierStakes(0) });
  assert.deepEqual(w.broken, []); assert.equal((w.row!.lockin_payload as { circuit_breaker: { triggered: boolean } }).circuit_breaker.triggered, false);
  assert.equal(w.row!.tier1_line_odds_stakes, undefined, "khong phanh thi khong dong vao Tang 1");
  assert.equal(evaluateBreaker({ lock, lineups: null, stakes: tierStakes(0) }).checked, false);
  const lock2 = mkLock(2.0, 1.0);
  const out = evaluateBreaker({ lock: lock2, lineups: { home: swapped("102"), away: side(XI) }, stakes: tierStakes(0), consensus: (lock2.lockin_payload as { consensus: never }).consensus,
    coefs: { att: { GK: 0, CB: 0.11, FB: 0, CM: 0, W: 0, ST: 0 }, def: { GK: 0, CB: 0, FB: 0, CM: 0, W: 0, ST: 0 } } });
  assert.equal(pk(out.row!.tier2_line_odds_stakes)?.stake, 35);
  assert.equal(backsOfCode("AH_HOME_-1"), "home"); assert.equal(backsOfCode("OU_OVER_2.5"), null);
});

// ---------------------------------------------------------------- Chạy qua runLockin: G3A -> G3B -> G3C
const FX: FxDef[] = [{ id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T15:00:00+00:00" }];
const ID1 = "20261206_EPL_arsenal_everton";
const T_A = new Date("2026-12-06T14:00:00Z"), T_B = new Date("2026-12-06T14:30:00Z"), T_C = new Date("2026-12-06T14:45:00Z");
const BOOKS = { 7001: [bookFull("A", ["1.70", "3.80", "5.00"], -1, "1.90", "1.95"), bookFull("B", ["1.72", "3.70", "4.90"], -1, "1.92", "1.93")] };
const mk = (details: Parameters<typeof fakeApiFootball>[0]["details"]) => { const f = fakeApiFootball({ fixtures: FX, books: BOOKS, details }); return new ApiFootball("k", f.fetch); };
const seed = (repo: MemoryRepo) => repo.baselines.set(ID1, { match_id: ID1, kickoff_time_gmt7: "2026-12-06T22:00:00+07:00", league_code: "EPL", league_name: "Premier League", match_title: "Arsenal vs Everton",
  home_team: "Arsenal", away_team: "Everton", poisson_home_win_prob: 70, poisson_draw_prob: 20, poisson_away_win_prob: 10, xg_source: "xg_real", xg_home_baseline: 2.4, xg_away_baseline: 0.7 });

test("runLockin: G3C quet lai doi hinh; khong ai bi thay thi giu nguyen lenh, co ghi nhan da quet", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo);
  await runLockin({ repo, odds: mk({}), now: T_A, season: "2026" });
  const b = await runLockin({ repo, odds: mk({}), now: T_B, season: "2026" });
  assert.equal(b.locked, 1);
  const before = JSON.stringify({ t1: repo.lockins.get(ID1)!.tier1_line_odds_stakes, t2: repo.lockins.get(ID1)!.tier2_line_odds_stakes });
  repo.clock = T_C;
  const c = await runLockin({ repo, odds: mk({}), now: T_C, season: "2026" });
  assert.equal(c.breakers, 0); assert.equal(c.considered, 1, JSON.stringify(c));
  assert.equal(JSON.stringify({ t1: repo.lockins.get(ID1)!.tier1_line_odds_stakes, t2: repo.lockins.get(ID1)!.tier2_line_odds_stakes }), before);
  assert.equal(repo.lockins.get(ID1)!.execution_status, "FINAL_LOCKED");
  assert.equal(repo.scans.some((s) => s.stage === "G3C" && s.ok), true);
  const again = await runLockin({ repo, odds: mk({}), now: new Date(T_C.getTime() + 60000), season: "2026" });
  assert.equal(again.considered, 0, "G3C da quet xong thi khong quet lai");
});

test("runLockin: G3C thay tru cot CB nha luc khoi dong => Tang 1 bi huy, khong con lenh ung ho nha, lock_snapshot giu nguyen", async () => {
  const repo = new MemoryRepo(CLUBS); seed(repo);
  await runLockin({ repo, odds: mk({}), now: T_A, season: "2026" });
  await runLockin({ repo, odds: mk({}), now: T_B, season: "2026" });
  const pre = repo.lockins.get(ID1)!;
  assert.ok(pre.tier1_line_odds_stakes, "truoc phanh phai co Tang 1 (xG that)");
  const snap = JSON.stringify(pre.lock_snapshot);
  repo.clock = T_C;
  const c = await runLockin({ repo, odds: mk({ 7001: { swapHome: { 2: 150 } } }), now: T_C, season: "2026" });
  assert.equal(c.breakers, 1, JSON.stringify(c));
  const post = repo.lockins.get(ID1)!;
  assert.equal(post.tier1_line_odds_stakes, null); assert.equal(post.tier1_market_code, null);
  const t2 = post.tier2_line_odds_stakes as { market: string; selection: string } | null;
  if (t2) { assert.equal(post.execution_status, "FINAL_LOCKED"); assert.notEqual(t2.selection, "HOME"); }
  else assert.equal(post.execution_status, "CIRCUIT_BREAKER_CANCELLED");
  assert.equal(JSON.stringify(post.lock_snapshot), snap, "lock_snapshot bat bien");
  assert.equal((post.lockin_payload as { circuit_breaker: { triggered: boolean } }).circuit_breaker.triggered, true);
});

test("runLockin: doi hinh chi hien sat gio (T-8p, chi con cua so G3C) thi G3C chot muon, khong phanh", async () => {
  const late = new Date("2026-12-06T14:52:00Z");
  const repo = new MemoryRepo(CLUBS); seed(repo); repo.clock = late;
  const r = await runLockin({ repo, odds: mk({}), now: late, season: "2026" });
  assert.equal(r.locked, 1, JSON.stringify(r)); assert.equal(repo.lockins.get(ID1)!.execution_status, "FINAL_LOCKED");
  assert.equal(repo.oddsRows.find((o) => o.stage === "CLOSING")?.bookmaker, "CONSENSUS");
});

test("runLockin: T-33p (truoc day roi vao ke ho giua G3A va G3B) van quet G3A, va ghi chan doan tung tran", async () => {
  const t = new Date("2026-12-06T14:27:00Z");
  const repo = new MemoryRepo(CLUBS); seed(repo); repo.clock = t;
  const r = await runLockin({ repo, odds: mk({}), now: t, season: "2026" });
  assert.equal(r.considered, 1, JSON.stringify(r));
  assert.ok(r.notes && r.notes.length === 1 && /G3A/.test(r.notes[0]) && /con 33 phut/.test(r.notes[0]) && /doi hinh:/.test(r.notes[0]), JSON.stringify(r.notes));
});

test("describeLineupRaw: noi ro thieu o dau (404, Lu rong, so cau thu da chinh)", async () => {
  const { describeLineupRaw } = await import("../src/providers/liveScore.ts");
  assert.match(describeLineupRaw(null), /404/);
  assert.match(describeLineupRaw({ Lu: [] }), /Lu rong/);
  const ps = (n: number) => Array.from({ length: n }, (_, i) => ({ Fp: `${i + 1}:1` })).concat([{ Fp: "0:0" } as never]);
  assert.match(describeLineupRaw({ Lu: [{ Tnb: 1, Ps: ps(11) }, { Tnb: 2, Ps: ps(3) }] }), /nha 11\/12, khach 3\/4/);
});

test("runLockin: lich da nam trong database thi VAN nap lich ngay vao nguon truoc khi hoi doi hinh (loi 19/12: nguon khong biet tran)", async () => {
  const t1 = new Date("2026-12-06T14:27:00Z"), t2 = new Date("2026-12-06T14:42:00Z");
  const repo = new MemoryRepo(CLUBS); seed(repo); repo.clock = t1;
  const odds = mk({});
  await runLockin({ repo, odds, now: t1, season: "2026" });   // lan 1: locate() nap lich vao repo
  let n = 0;
  const spy = new Proxy(odds, { get(t, p) { if (p === "fixturesOnDate") return (...a: unknown[]) => { n++; return (t as never as Record<string, (...x: unknown[]) => unknown>).fixturesOnDate(...a); }; const v = (t as never as Record<string | symbol, unknown>)[p]; return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(t) : v; } });
  repo.clock = t2;
  await runLockin({ repo, odds: spy as typeof odds, now: t2, season: "2026" });   // lan 2: lich da co trong repo
  assert.ok(n >= 1, "phai goi fixturesOnDate de nguon biet tran truoc khi hoi doi hinh");
});
