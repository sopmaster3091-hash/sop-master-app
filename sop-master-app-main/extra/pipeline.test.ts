// Kiem thu goc + the xuyen suot GD1 -> GD2 -> GD3 -> tat toan. Chay: node --experimental-strip-types --no-warnings --test extra/pipeline.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseExtraOddsText, pairToDecimal } from "./extraOdds.ts";
import { baselineExtra, buildCornerStats, cornerRowsFromMatch, leagueAvgTotalFouls, parseFdCornerCsv } from "./history.ts";
import type { CornerRow } from "./history.ts";
import { evaluateExtraTracking, extraMovement, linesFromSnapshots, snapshotRows } from "./tracking.ts";
import { extraLockinInfo, mergeCandidates } from "./lockin.ts";
import { cardCount, parseExtraCode, settleExtra } from "./settle.ts";
import { cornerCardCandidates } from "./cornersCards.ts";
import { assignTiers, tierStakes } from "../engine/index.ts";
import { buildCardStats } from "../src/pipeline/cardRisk.ts";
import { parseFdCsv } from "../src/providers/footballDataCsv.ts";

const ctx = { lineupVerified: true, xgSource: "xg_real", excludeBacks: [], demoteBacks: [], smartMoney: null, stakes: tierStakes(0) } as const;

// ---------------------------------------------------------------- doc gia nha cai
test("doc gia: HK -> thap phan, dong 1/4, chap nha cho + = nha chap (engine am), thap phan san, bookmaker, dong loi bao ro", () => {
  const r = parseExtraOddsText([
    "# ghi chu bi bo qua",
    "goc tx 9/9.5 0.88 0.98",
    "Góc Chấp 0.5 0.92 0.94",
    "goc chap -1 0.95 0.91",
    "thẻ tx 4.5 1.90 1.90 Saba",
    "xyz 123",
    "goc tx 9.5 0.50 0.50",
  ].join("\n"));
  assert.equal(r.lines.length, 4); assert.equal(r.errors.length, 2);
  const [a, b, c, d] = r.lines;
  assert.deepEqual([a.kind, a.market, a.line, a.a, a.b, a.bookmaker], ["CORNER", "OU", 9.25, 1.88, 1.98, "SBOBET"]);
  assert.deepEqual([b.market, b.line, b.a, b.b], ["AH", -0.5, 1.92, 1.94]);
  assert.equal(c.line, 1, "so am = nha duoc chap -> engine duong");
  assert.deepEqual([d.kind, d.a, d.b, d.bookmaker], ["CARD", 1.9, 1.9, "Saba"]);
  assert.match(r.errors[0].why, /dinh dang/); assert.match(r.errors[1].why, /bien loi nhuan/);
  assert.equal(pairToDecimal(1.9, 1.95)![0], 1.9);
});

// ---------------------------------------------------------------- GD1
test("GD1: lich su goc tu CSV football-data (HC/AC), time-decay 10 tran gan nhat, duoi 5 tran thi null", () => {
  const csv = "Div,Date,HomeTeam,AwayTeam,Referee,HF,AF,HC,AC,HY,AY,HR,AR\nE0,15/08/2026,Arsenal,Everton,M Oliver,10,12,6,3,2,3,0,0\nE0,22/08/2026,Everton,Arsenal,M Oliver,11,9,x,4,1,1,0,0\n";
  const ms = parseFdCornerCsv(csv);
  assert.equal(ms.length, 2); assert.equal(ms[1].hc, null);
  const id = (n: string) => n.toLowerCase();
  assert.deepEqual(cornerRowsFromMatch(ms[0], id), [
    { team: "arsenal", match_date: "2026-08-15", opponent: "everton", corners_for: 6, corners_against: 3, is_home: true, goals_for: null, goals_against: null },
    { team: "everton", match_date: "2026-08-15", opponent: "arsenal", corners_for: 3, corners_against: 6, is_home: false, goals_for: null, goals_against: null }]);
  assert.deepEqual(cornerRowsFromMatch(ms[1], id), [], "thieu goc thi khong ghi, khong dien 0");
  const rows: CornerRow[] = [6, 5, 7, 4, 8].map((f, i) => ({ team: "x", match_date: `2026-09-0${i + 1}`, opponent: "y", corners_for: f, corners_against: [3, 2, 4, 3, 3][i] }));
  const st = buildCornerStats(rows, new Date("2026-12-19"));
  const sx = st.of("x")!;   // 5 tran deu trong so 0.10 -> bang trung binh cong (sai so lam tron so thuc)
  assert.ok(Math.abs(sx.for - 6) < 1e-9 && Math.abs(sx.against - 3) < 1e-9 && sx.games === 5);
  assert.equal(buildCornerStats(rows.slice(0, 4), new Date("2026-12-19")).of("x"), null);
  assert.equal(buildCornerStats(rows, new Date("2026-09-03")).of("x"), null, "chi dung tran truoc asOf");
});

function fakeLeagueCsv(): string {
  const teams = ["Arsenal", "Everton", "Chelsea", "Fulham"], pairs: [string, string][] = [];
  for (const h of teams) for (const a of teams) if (h !== a) pairs.push([h, a]);
  const lines = ["Div,Date,HomeTeam,AwayTeam,Referee,HF,AF,HC,AC,HY,AY,HR,AR"];
  for (let i = 0; i < 24; i++) {
    const [h, a] = pairs[i % 12]; const d = new Date(Date.UTC(2026, 7, 15 + i * 3));
    const dd = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
    lines.push(`E0,${dd},${h},${a},M Oliver,${11 + (i % 3)},${12 + (i % 2)},${5 + (i % 4)},${3 + (i % 3)},${2 + (i % 3)},${2 + (i % 2)},${i % 7 === 0 ? 1 : 0},0`);
  }
  return lines.join("\n");
}

test("GD1: ky vong goc va the cho mot tran tu CSV; thieu du lieu thi null kem ly do", () => {
  const csv = fakeLeagueCsv(), asOf = new Date("2026-12-19"), id = (n: string) => n.toLowerCase();
  const corners = buildCornerStats(parseFdCornerCsv(csv).flatMap((m) => cornerRowsFromMatch(m, id)), asOf);
  const fd = parseFdCsv(csv), cards = buildCardStats(fd, id, asOf);
  const lg = leagueAvgTotalFouls(fd, asOf);
  assert.ok(lg !== null && lg > 20 && lg < 30);
  const r = baselineExtra({ homeId: "arsenal", awayId: "everton", corners, cards, refereeName: "Michael Oliver", leagueAvgTotalFouls: lg });
  assert.deepEqual(r.why, []);
  assert.ok(r.corners && r.corners.home > 3 && r.corners.home < 9 && r.corners.away > 2 && r.corners.away < 8);
  assert.ok(r.cards && Math.abs(r.cards.home + r.cards.away - r.cards.total) < 1e-9 && r.cards.total > 3 && r.cards.total < 8);
  const miss = baselineExtra({ homeId: "arsenal", awayId: "nobody", corners, cards, refereeName: null, leagueAvgTotalFouls: null });
  assert.equal(miss.corners, null); assert.equal(miss.cards, null);
  assert.ok(miss.why.some((w) => /goc: nobody/.test(w)) && miss.why.some((w) => /trong tai/.test(w)));
});

// ---------------------------------------------------------------- GD2
const PREV = parseExtraOddsText("goc tx 9.5 0.95 0.91\ngoc chap 0.5 0.95 0.91\nthe tx 4.5 0.90 0.94").lines;
const CUR = parseExtraOddsText("goc tx 10 0.90 0.96\ngoc chap 0.5 0.95 0.91\nthe tx 4.5 0.90 0.94").lines;

test("GD2: snapshot di qua lai khong mat thong tin; bien dong theo dong va theo gia; thieu ky vong/gia duoc bao", () => {
  const rows = snapshotRows("20261219_EPL_arsenal_everton", "T3H", PREV, new Date("2026-12-19T10:00:00Z"));
  assert.equal(rows.length, 3); assert.deepEqual(linesFromSnapshots(rows), PREV);
  const mv = extraMovement(PREV, CUR);
  const cOu = mv.find((m) => m.kind === "CORNER" && m.market === "OU")!;
  assert.deepEqual([cOu.lineFrom, cOu.lineTo, cOu.towards], [9.5, 10, "OVER"]);
  assert.equal(mv.find((m) => m.kind === "CORNER" && m.market === "AH")!.towards, null, "khong doi");
  const priceOnly = extraMovement(parseExtraOddsText("the tx 4.5 1.90 1.95").lines, parseExtraOddsText("the tx 4.5 1.80 2.05").lines);
  assert.equal(priceOnly[0].towards, "OVER", "gia Tai ngan di, dong giu nguyen -> huong Tai");
  const t = evaluateExtraTracking({ mu: { corners: { home: 7, away: 6 }, cards: null }, cur: CUR, prev: PREV });
  assert.ok(t.candidates.every((c) => c.market.startsWith("CORNER")));
  assert.deepEqual(t.missing, ["co gia the nhung thieu ky vong GD1"]);
});

// ---------------------------------------------------------------- GD3 + tat toan
test("GD3: ghep voi keo thuong, sàn odds loai 1X2 1.29, Tang 1/2 la keo goc/the Edge cao nhat; tat toan khop", () => {
  const mu = { corners: { home: 7, away: 6 }, cards: { home: 3.2, away: 3.0 } };
  const cur = parseExtraOddsText("goc tx 9.5 0.95 0.91\nthe tx 4.5 0.90 0.94").lines;
  const t = evaluateExtraTracking({ mu, cur });
  const inter = { market: "1X2", selection: "AWAY", line: null, odds: 1.29, pModel: 0.894, pMarket: 0.734, pFinal: 0.782, edge: 0.048, backs: "away" as const };
  const all = mergeCandidates([inter], t.candidates);
  assert.equal(all.length, 1 + t.candidates.length);
  const r = assignTiers(all as never, ctx);
  assert.equal(r.tier1?.market_code, "CORNER_OU_OVER_9.5"); assert.equal(r.tier2?.market_code, "CARD_OU_OVER_4.5");
  assert.ok(r.tier1!.odds >= 1.85 && r.tier2!.odds >= 1.75);
  assert.notEqual(r.tier1?.market_code, "1X2_AWAY");
  const bad = mergeCandidates([], [{ ...t.candidates[0], edge: NaN }]); assert.equal(bad.length, 0);
  // E-08 + SP
  const info = extraLockinInfo({ ccri: 8, spReview: true, cands: t.candidates });
  assert.deepEqual(info.codes, ["E-08"]); assert.ok(info.labels.includes("[CANH BAO KEO THE VALUE]"));
  assert.ok(info.labels.some((l) => /Goi y the: CARD_OU_OVER_4.5/.test(l)));
  assert.equal(info.spCorner?.market_code, "CORNER_OU_OVER_9.5"); assert.equal(info.spCorner?.meets_tier2, true);
  assert.deepEqual(extraLockinInfo({ ccri: 6, spReview: false, cands: t.candidates }), { codes: [], labels: [], spCorner: null });
  // tat toan
  assert.deepEqual(parseExtraCode("CARD_AH_HOME_-0.5"), { kind: "CARD", market: "AH", selection: "HOME", line: -0.5 });
  assert.equal(settleExtra("CORNER_OU_OVER_9.5", { corners: { home: 6, away: 5 } }), "WIN");
  assert.equal(settleExtra("CORNER_OU_OVER_9.5", { corners: { home: 5, away: 4 } }), "LOSE");
  assert.equal(settleExtra("CORNER_OU_OVER_9.25", { corners: { home: 5, away: 4 } }), "HALF_LOSE");
  assert.equal(settleExtra("CARD_AH_HOME_-0.5", { cards: { home: 3, away: 2 } }), "WIN");
  assert.equal(settleExtra("CARD_AH_AWAY_-0.5", { cards: { home: 3, away: 2 } }), "LOSE");
  assert.equal(settleExtra("CARD_OU_OVER_4", { cards: { home: 2, away: 2 } }), "PUSH");
  assert.equal(settleExtra("CORNER_OU_OVER_9.5", {}), null, "thieu so thuc te thi khong doan");
  assert.equal(settleExtra("1X2_HOME", { corners: { home: 1, away: 0 } }), null);
  assert.equal(cardCount(3, 1), 4);
  void cornerCardCandidates;
});

// ---------------------------------------------------------------- bang the that (Oddspedia, Brentford - Newcastle, gia thap phan Marathonbet)
test("The chi Tai/Xiu: bang Oddspedia nhieu dong; chi dong gan dong chinh duoc xet, dong xa (gia lech nang) bi loai", () => {
  const r = parseExtraOddsText([
    "the tx 4 1.82 1.86 Marathonbet",
    "the tx 2 1.04 6.80 Marathonbet",
    "the tx 2.25 1.11 4.90 Marathonbet",
    "the tx 2.5 1.19 3.84 Marathonbet",
  ].join("\n"));
  assert.equal(r.errors.length, 0); assert.equal(r.lines.length, 4);
  assert.deepEqual([r.lines[0].line, r.lines[0].a, r.lines[0].b, r.lines[0].bookmaker], [4, 1.82, 1.86, "Marathonbet"]);
  const mu = { cards: { home: 2.4, away: 2.3 } };
  const near = evaluateExtraTracking({ mu, cur: r.lines });
  assert.deepEqual([...new Set(near.candidates.map((c) => c.line))], [4], "chi dong chinh 4");
  assert.equal(near.candidates.length, 2);
  assert.ok(near.candidates.every((c) => c.market === "CARD_OU"));
  const all = evaluateExtraTracking({ mu, cur: r.lines, maxLineGap: Infinity });
  assert.equal(all.candidates.length, 8, "khong gioi han thi xet ca 4 dong");
  // Them dong 4.5 va 3.5 gan dong chinh thi cung duoc xet (khoang cach <= 1)
  const ladder = parseExtraOddsText("the tx 3.5 1.45 2.55\nthe tx 4 1.82 1.86\nthe tx 4.5 2.20 1.65\nthe tx 6 6.0 1.10").lines;
  const lad = evaluateExtraTracking({ mu, cur: ladder });
  assert.deepEqual([...new Set(lad.candidates.map((c) => c.line))].sort((a, b) => a - b), [3.5, 4, 4.5]);
});

test("buildCornerStats: time-decay (5 tran moi nhat w=0.10, 5 tran cu w=0.06), khong phai trung binh cong", () => {
  const mk = (i: number, f: number, a: number) => ({ team: "x", match_date: `2026-11-${String(30 - i).padStart(2, "0")}`, opponent: "y", corners_for: f, corners_against: a });
  const rows = [...[0, 1, 2, 3, 4].map((i) => mk(i, 8, 2)), ...[5, 6, 7, 8, 9].map((i) => mk(i, 4, 6))];   // 5 tran moi: 8 thuong/2 bi; 5 tran cu: 4/6
  const r = buildCornerStats(rows, new Date("2026-12-10")).of("x")!;
  assert.ok(Math.abs(r.for - 6.5) < 1e-9, `for ${r.for}`);       // (5*.10*8 + 5*.06*4)/0.8 = 6.5 (trung binh cong se ra 6.0)
  assert.ok(Math.abs(r.against - 3.5) < 1e-9, `against ${r.against}`);
  assert.equal(r.games, 10);
  assert.equal(buildCornerStats(rows.slice(0, 4), new Date("2026-12-10")).of("x"), null);   // < 5 tran -> null (khong doan)
});

test("buildCardStats: the trong tai va pham loi doi theo time-decay (5 tran moi w=0.10, 5 tran cu w=0.06), khong phai trung binh cong", () => {
  const fd = (i: number, hy: number, ay: number, hf: number, af: number) => ({ date: `2026-11-${String(30 - i).padStart(2, "0")}`, home: "A", away: "B", referee: "M Oliver", hf, af, hy, ay, hr: 0, ar: 0 }) as never;
  // 5 tran moi nhat: 4 vang (2+2), A pham 14; 5 tran cu: 2 vang (1+1), A pham 8 (B 10)
  const rows = [...[0, 1, 2, 3, 4].map((i) => fd(i, 2, 2, 14, 10)), ...[5, 6, 7, 8, 9].map((i) => fd(i, 1, 1, 8, 10))];
  const st = buildCardStats(rows, (n) => n.toLowerCase(), new Date("2026-12-10"));
  const ref = st.referee("M Oliver")!;
  assert.ok(Math.abs(ref.yellow - (5 * 0.1 * 4 + 5 * 0.06 * 2) / 0.8) < 1e-9, `the vang ${ref.yellow}`);   // 3.25 (trung binh cong ra 3.0)
  assert.ok(Math.abs(st.fouls("a")!.avg - (5 * 0.1 * 14 + 5 * 0.06 * 8) / 0.8) < 1e-9);                      // 11.75 (trung binh cong ra 11.0)
  assert.equal(st.fouls("a")!.games, 10);
  assert.equal(buildCardStats(rows.slice(0, 2), (n) => n.toLowerCase(), new Date("2026-12-10")).referee("M Oliver"), null);   // < 3 tran
});
