import { test } from "node:test";
import assert from "node:assert/strict";
import { marketSignals, smartText, openMarketPoint } from "../src/pipeline/marketFlow.ts";
import { findArbRow, parseArbworld } from "../src/providers/arbworld.ts";
import { pickOpeningOdds, openingColumns } from "../src/pipeline/openingOdds.ts";
import { SupabaseRepo } from "../src/repo.ts";
import { assignTiers } from "../engine/index.ts";

const open = { handicap: -0.5, oddsHome: 1.96, oddsAway: 1.9, overunder: 2.5, oddsOver: 1.9, oddsUnder: 1.9, homeProb: 0.5, awayProb: 0.25 };

test("chap: doi muc la manh, giam gia cung muc la nhe", () => {
  assert.deepEqual([marketSignals(open, { ...open, handicap: -0.75 }).ah.side, marketSignals(open, { ...open, handicap: -0.75 }).ah.strength], ["home", "strong"]);
  const w = marketSignals(open, { ...open, oddsHome: 1.86 });
  assert.equal(w.ah.side, "home"); assert.equal(w.ah.strength, "weak");
  assert.equal(marketSignals(open, { ...open, oddsHome: 1.9 }).ah.side, null);
  assert.equal(marketSignals(open, { ...open, overunder: 2.75 }).ou.side, "over");
  assert.match(smartText(w)!, /BIEN DONG NHE.*nha/);
});

test("tien that nguoc bien dong gia thi ghi xung dot", () => {
  const p = (over: number, under: number) => ({ total: 1000, home: null, draw: null, away: null, totalOu: 1000, over, under });
  const s = marketSignals(open, { ...open, oddsOver: 1.75 }, { cur: p(0.3, 0.7), first: p(0.5, 0.5) });
  assert.equal(s.ou.conflict, true); assert.equal(s.ou.side, null);
});

test("doc moneyway theo dong va ghep ten", () => {
  const rows = parseArbworld("<tr><td>Dec 26, 12:30</td><td>English Premier League Aston Villa &mdash; Leeds United</td><td>2.1 60.0%&pound;600</td><td>3.4 15%£150</td><td>3.5 25%£250</td><td>£1,000 odds</td></tr>", 3);
  assert.equal(findArbRow(rows, ["Aston Villa"], ["Leeds United"])?.total, 1000);
  assert.equal(findArbRow(rows, ["Leeds United"], ["Aston Villa"]), null);
});

test("cot opening lay gia mo that, gia luc quet nam o now", () => {
  const book = { name: "SBOBET", ah: [{ line: -0.75, home: 1.9, away: 1.95 }], ou: [], open: { ah: [{ line: -0.5, home: 1.93, away: 1.93 }], ou: [] } };
  const o = pickOpeningOdds([book])!;
  assert.equal(o.handicap, -0.5); assert.equal(o.now!.handicap, -0.75);
  assert.equal(openMarketPoint(openingColumns(o, "x"))!.handicap, -0.5);
});

test("GD2 doc duoc keo mo va tin hieu chi loc dung thi truong", async () => {
  let url = "";
  await new SupabaseRepo("https://x.co", "k", (async (u: string) => { url = u; return new Response("[]"); }) as never).baselinesSince("a", "b");
  assert.match(url, /handicap_opening/);
  const c = (market: string, selection: string, edge: number) => ({ market, selection, line: market === "1X2" ? null : 2.5, odds: 1.95, pModel: 0.6, pMarket: 0.5, pFinal: 0.56, edge, backs: market === "OU" ? null : "home" });
  const r = assignTiers([c("1X2", "HOME", 0.06), c("OU", "OVER", 0.05), c("OU", "UNDER", 0.04)] as never, { lineupVerified: true, xgSource: "xg", excludeBacks: [], demoteBacks: [], smartMoney: "away", marketMoney: { ou: { side: "under" } }, stakes: { t1: 100, t2: 50, t3: 0, t4: 0, halted: false, quickReport: false } });
  assert.equal(r.tier2?.market_code, "OU_UNDER_2.5");
});

test("dong tien loc ca Tang 1: keo Edge cao nhat nguoc dong tien thi lui sang keo ke tiep", () => {
  const c = (market: string, selection: string, edge: number) => ({ market, selection, line: market === "1X2" ? null : 2.5, odds: 2, edge, pModel: 0.55, pMarket: 0.5, pFinal: 0.53, backs: null });
  const r = assignTiers([c("OU", "OVER", 0.08), c("OU", "UNDER", 0.05)] as never, { lineupVerified: true, xgSource: "xg", excludeBacks: [], demoteBacks: [], smartMoney: null, marketMoney: { ou: { side: "under" } }, stakes: { t1: 2, t2: 1, halted: false, quickReport: false } as never });
  assert.equal(r.tier1?.selection, "UNDER");
  assert.equal(r.tier2, null);
});
