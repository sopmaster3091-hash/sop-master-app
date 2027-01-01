import { test } from "node:test";
import assert from "node:assert/strict";
import { assignTiers, betPnl, buildTickets, parlayPnl, payoutMultiplier, settleBet, tierStakes } from "../engine/index.ts";
import type { Candidate, PoolLeg } from "../engine/index.ts";
import { analyzeSquad, withRoles } from "../src/pipeline/squad.ts";
import { rciiOf, blewLead } from "../src/pipeline/audit4b.ts";
import { settleSingles } from "../src/pipeline/settlement.ts";
import type { MinuteRow } from "../src/repo.ts";

test("tat toan: 1X2, chap 1/4 (nua thang), tai/xiu 1/4, hoa tien, xien", () => {
  assert.equal(settleBet("1X2", "HOME", null, 2, 1), "WIN"); assert.equal(settleBet("1X2", "DRAW", null, 2, 1), "LOSE");
  assert.equal(settleBet("AH", "HOME", -0.75, 1, 0), "HALF_WIN");   // -0.5 thang, -1 hoa
  assert.equal(settleBet("AH", "HOME", -0.25, 0, 0), "HALF_LOSE");  // 0 hoa, -0.5 thua
  assert.equal(settleBet("AH", "AWAY", -1, 1, 0), "PUSH");          // khach +1, thua 0-1 => hoa
  assert.equal(settleBet("AH", "AWAY", -1.5, 1, 0), "WIN");
  assert.equal(settleBet("OU", "OVER", 2.75, 2, 1), "HALF_WIN");    // 3 ban: 2.5 thang, 3.0 hoa
  assert.equal(settleBet("OU", "UNDER", 2.5, 2, 1), "LOSE");
  assert.equal(betPnl("HALF_WIN", 2, 10), 5); assert.equal(betPnl("HALF_LOSE", 2, 10), -5);
  assert.equal(betPnl("PUSH", 1.9, 10), 0); assert.ok(Math.abs(betPnl("WIN", 1.6, 35) - 21) < 1e-9);
  assert.equal(payoutMultiplier("HALF_WIN", 2), 1.5);
  // xien: chan hoa tinh 1, chan thua huy ve
  assert.ok(Math.abs(parlayPnl([{ result: "WIN", odds: 1.5 }, { result: "PUSH", odds: 1.8 }], 15) - 15 * 0.5) < 1e-9);
  assert.equal(parlayPnl([{ result: "WIN", odds: 1.5 }, { result: "LOSE", odds: 1.8 }], 15), -15);
});

test("phanh von: muc 3 cuoc lai o muc 2 kem bao cao nhanh, muc 4 dung", () => {
  assert.equal(tierStakes(0).t1, 45);
  const l3 = tierStakes(3);
  assert.equal(l3.halted, false); assert.equal(l3.t1, 30); assert.equal(l3.t3, 0); assert.equal(l3.quickReport, true);
  assert.equal(tierStakes(4).halted, true);
});

const cand = (o: Partial<Candidate> & Pick<Candidate, "market" | "selection" | "edge">): Candidate =>
  ({ line: null, odds: 1.9, pModel: 0.6, pMarket: 0.5, pFinal: 0.55, backs: null, ...o });

test("Tang 1/2: xG thay bang ban thang thi khong co Tang 1; Edge >= 3% moi len Tang 1, >= 2% Tang 2; loai keo ben gay truc doc", () => {
  const cs = [cand({ market: "1X2", selection: "HOME", edge: 0.05, backs: "home" }), cand({ market: "OU", selection: "OVER", line: 2.5, edge: 0.025 }), cand({ market: "AH", selection: "AWAY", line: 1, edge: 0.01, backs: "away" })];
  const base = { lineupVerified: true, excludeBacks: [], demoteBacks: [], smartMoney: null, stakes: tierStakes(0) } as const;
  const real = assignTiers(cs, { ...base, xgSource: "xg_real" });
  assert.equal(real.tier1?.market_code, "1X2_HOME"); assert.equal(real.tier1?.stake, 45);
  assert.equal(real.tier2?.market_code, "OU_OVER_2.5"); assert.equal(real.tier2?.stake, 35);
  const gb = assignTiers(cs, { ...base, xgSource: "goals_based" });
  assert.equal(gb.tier1, null); assert.equal(gb.tier2?.market_code, "1X2_HOME");
  assert.ok(gb.labels.some((l) => /XG THAY BANG BAN THANG/.test(l)));
  const ex = assignTiers(cs, { ...base, xgSource: "xg_real", excludeBacks: ["home"] });
  assert.equal(ex.tier1, null, "OU chi 2.5% khong dat 3% cua Tang 1"); assert.equal(ex.tier2?.market_code, "OU_OVER_2.5");
  const dem = assignTiers(cs, { ...base, xgSource: "xg_real", demoteBacks: ["home"] });
  assert.equal(dem.tier1, null); assert.equal(dem.tier2?.market_code, "1X2_HOME"); assert.ok(dem.codes.includes("E-07"));
  const sm = assignTiers(cs, { ...base, xgSource: "goals_based", smartMoney: "away" });
  assert.notEqual(sm.tier2?.market_code, "1X2_HOME", "Smart Money di nguoc phia duoc chon thi bo");
  assert.deepEqual(assignTiers(cs, { ...base, xgSource: "xg_real", lineupVerified: false }).codes, ["E-02"]);
  assert.equal(assignTiers(cs, { ...base, xgSource: "xg_real", stakes: tierStakes(4) }).tier1, null);
});

const leg = (id: string, odds: number, min = 0): PoolLeg => ({ matchId: id, kickoff: new Date(Date.UTC(2026, 11, 6, 15, min)), odds, pFinal: 0.8, edge: 0.04, lineupVerified: true, marketCode: "1X2_HOME" });
test("xien: Tang 3 = 2-3 chan (uu tien nhieu chan), odds gop >= 1.70 khong tran, tong Edge >= 6%; Tang 4 = 4-6 chan, payout >= 3.50; moi tran 1 ve; lech gio > 55 phut khong ghep", () => {
  const t3 = buildTickets([leg("a", 1.45), leg("b", 1.45), leg("c", 1.45)], 3);
  assert.equal(t3.length, 1); assert.equal(t3[0].legs.length, 3, "uu tien nhieu chan: du 3 chan thi ghep xien 3, khong ha xuong xien 2"); assert.ok(t3[0].gross >= 1.7);
  const t3two = buildTickets([leg("a", 1.45), leg("b", 1.45)], 3);
  assert.equal(t3two.length, 1); assert.equal(t3two[0].legs.length, 2, "chi co 2 chan thi moi chon xien 2");
  const t3b = buildTickets([leg("a", 1.45), leg("b", 1.45), { ...leg("c", 1.45), pFinal: 0.95 }], 3);
  assert.ok(t3b[0].legs.some((l) => l.matchId === "c"), "uu tien chan co win rate cao hon");
  assert.equal(buildTickets([leg("a", 1.2), leg("b", 1.2)], 3).length, 0, "odds 1.44 < 1.70");
  assert.equal(buildTickets([leg("a", 1.31), leg("b", 1.31)], 3).length, 1, "san chan 1.31: 1.716 >= 1.70");
  assert.equal(buildTickets([leg("a", 1.3), leg("b", 1.5)], 3).length, 0, "chan duoi 1.31 bi loai");
  assert.equal(buildTickets([leg("a", 1.45), leg("b", 1.45, 56)], 3).length, 0, "lech 56 phut");
  assert.equal(buildTickets([leg("a", 1.45), leg("b", 1.45, 55)], 3).length, 1);
  const t4 = buildTickets([leg("a", 1.4), leg("b", 1.4), leg("c", 1.4), leg("d", 1.4)], 4);
  assert.equal(t4.length, 1); assert.ok(t4[0].gross >= 3.5);
  assert.equal(buildTickets([leg("a", 1.2), leg("b", 1.2), leg("c", 1.2), leg("d", 1.2)], 4).length, 0, "payout 2.07 < 3.50");
});

test("settleSingles: chi tat toan khi FINAL_LOCKED", () => {
  const pick = { market: "1X2", selection: "HOME", line: null, odds: 1.6, stake: 35 };
  assert.equal(settleSingles({ match_id: "x", execution_status: "T1H_LINEUP_VERIFIED", official_lineup_check: true, tier2_line_odds_stakes: pick }, 2, 0).results.length, 0);
  const s = settleSingles({ match_id: "x", execution_status: "FINAL_LOCKED", official_lineup_check: true, tier2_line_odds_stakes: pick }, 2, 0);
  assert.ok(Math.abs(s.tier2! - 21) < 1e-9); assert.equal(s.tier1, null); assert.equal(s.totalStake, 35);
});

const P = (i: number, pos: string, grid: string) => ({ id: String(i), name: `P${i}`, pos, grid });
test("vai tro theo so do: GK, trung ve/bien, tien ve canh, tien dao", () => {
  const xi = [P(1, "G", "1:1"), P(2, "D", "2:1"), P(3, "D", "2:2"), P(4, "D", "2:3"), P(5, "D", "2:4"), P(6, "M", "3:1"), P(7, "M", "3:2"), P(8, "M", "3:3"), P(9, "M", "3:4"), P(10, "F", "4:1"), P(11, "F", "4:2")];
  assert.deepEqual(withRoles(xi).map((p) => p.role), ["GK", "FB", "CB", "CB", "FB", "W", "CM", "CM", "W", "ST", "ST"]);
});

function logFor(club: string, n: number, opts: { rating?: number; absent?: number[]; benchRating?: Record<number, number> } = {}): MinuteRow[] {
  const rows: MinuteRow[] = [];
  for (let m = 0; m < n; m++) {
    for (let i = 0; i < 11; i++) {
      if (opts.absent?.includes(i)) continue;
      rows.push({ match_ref: `m${m}`, match_date: `2026-12-0${5 - m}`, club_id: club, player_id: `af:${100 + i}`, player_name: `P${i}`, minutes_played: 90, competition_kind: "domestic_league",
        is_starter: true, rating: opts.rating ?? 7, pos: "M", role: i === 0 ? "GK" : i <= 4 ? (i === 1 || i === 4 ? "FB" : "CB") : i <= 8 ? "CM" : "ST", fouls: 1, yellow_cards: 0, red_cards: 0, source: "x" });
    }
    for (const [k, r] of Object.entries(opts.benchRating ?? {})) rows.push({ match_ref: `m${m}`, match_date: `2026-12-0${5 - m}`, club_id: club, player_id: `af:${100 + Number(k)}`, player_name: `S${k}`, minutes_played: 15, competition_kind: "domestic_league", is_starter: false, rating: r, pos: "M", role: null, fouls: 0, yellow_cards: 0, red_cards: 0, source: "x" });
  }
  return rows;
}
const XI = [P(100, "G", "1:1"), P(101, "D", "2:1"), P(102, "D", "2:2"), P(103, "D", "2:3"), P(104, "D", "2:4"), P(105, "M", "3:1"), P(106, "M", "3:2"), P(107, "M", "3:3"), P(108, "M", "3:4"), P(109, "F", "4:1"), P(110, "F", "4:2")];

test("squad: nhat ky chua du thi tra null (khong dien thay); du nhat ky thi tinh LFI, truc doc vang, RQI", () => {
  const ko = new Date("2026-12-06T15:00:00Z");
  const empty = analyzeSquad({ clubId: "arsenal", starters: withRoles(XI), subs: [], log: [], kickoff: ko });
  assert.equal(empty.lfi, null); assert.equal(empty.rqi, null); assert.equal(empty.coreAbsent, null);

  const full = analyzeSquad({ clubId: "arsenal", starters: withRoles(XI), subs: [], log: logFor("arsenal", 5), kickoff: ko });
  assert.ok(full.lfi !== null && full.lfi > 0);
  assert.equal(full.usualKnown, true); assert.equal(full.coreAbsent!.gk, false); assert.equal(full.rqi, 100);

  // thu mon (id 100) va 1 trung ve (id 102) khong co mat; nguoi thay thế co diem 6.0
  const today = withRoles([P(120, "G", "1:1"), XI[1], P(121, "D", "2:2"), XI[3], XI[4], ...XI.slice(5)]);
  const log = [...logFor("arsenal", 5), ...[120, 121].flatMap((id) => [0, 1, 2].map((m) => ({ match_ref: `m${m}`, match_date: `2026-12-0${5 - m}`, club_id: "arsenal", player_id: `af:${id}`, player_name: `N${id}`, minutes_played: 20, competition_kind: "domestic_league", is_starter: false, rating: 6, pos: "D", role: null, fouls: 0, yellow_cards: 0, red_cards: 0, source: "x" } as MinuteRow)))];
  const sq = analyzeSquad({ clubId: "arsenal", starters: today, subs: [], log, kickoff: ko });
  assert.equal(sq.coreAbsent!.gk, true); assert.equal(sq.coreAbsent!.cb, true);
  assert.ok(sq.rqi !== null && sq.rqi < 100, `rqi=${sq.rqi}`);
  assert.ok(sq.absent !== null && sq.absent.length > 0);
});

test("RCII (xap xi theo ban thang) va bi lat keo", () => {
  const ev = [
    { minute: 30, type: "card" as const, detail: "Red Card", teamName: "H", playerId: "1", playerName: "a" },
    { minute: 60, type: "goal" as const, detail: "Normal Goal", teamName: "A", playerId: "2", playerName: "b" },
  ];
  assert.ok(Math.abs(rciiOf(ev, "H") - (60 / 90)) < 1e-9);
  assert.equal(rciiOf(ev, "A"), 0);
  const late = [{ minute: 85, type: "card" as const, detail: "Red Card", teamName: "H", playerId: "1", playerName: "a" }, { minute: 88, type: "goal" as const, detail: "Normal Goal", teamName: "A", playerId: "2", playerName: "b" }];
  assert.ok(rciiOf(late, "H") < 0.15, "the do muon khong tinh L-01");
  const g = [{ minute: 10, type: "goal" as const, detail: "Normal Goal", teamName: "H", playerId: "1", playerName: "a" }, { minute: 70, type: "goal" as const, detail: "Normal Goal", teamName: "A", playerId: "2", playerName: "b" }, { minute: 80, type: "goal" as const, detail: "Normal Goal", teamName: "A", playerId: "3", playerName: "c" }];
  assert.equal(blewLead(g, "H", "A", "home", 1, 2), true);
  assert.equal(blewLead(g, "H", "A", "away", 1, 2), false);
});
