import { test } from "node:test";
import assert from "node:assert/strict";
import { pickScore, scoreCandidates, settleScore } from "../engine/index.ts";
import { ARB_PAGES, CS_COLUMNS, parseArbworld } from "../src/providers/arbworld.ts";

const table = CS_COLUMNS.map((score) => ({ score, odds: score === "2-0" ? 25 : 12 }));

test("ty so: bo bien ca bang, chi tra ty so cu the; chon Edge cao nhat dat nguong", () => {
  const c = scoreCandidates(2.4, 0.5, table);
  assert.equal(c.length, 16);
  const p = pickScore(2.4, 0.5, table, 5)!;
  assert.equal(p.selection, "2-0"); assert.equal(p.market_code, "CS_2-0"); assert.ok(p.edge >= 0.01);
  assert.equal(pickScore(2.4, 0.5, table, 0), null, "phanh von khoa Tang 4");
  assert.equal(pickScore(2.4, 0.5, table.slice(0, 5), 5), null, "bang thieu");
  assert.equal(settleScore("2-0", 2, 0), "WIN"); assert.equal(settleScore("2-0", 2, 1), "LOSE"); assert.equal(settleScore("OHW", 5, 0), null);
});

test("doc dong moneyway ty so cua Arbworld (19 cot: gia, % tien, tien)", () => {
  const cells = CS_COLUMNS.map((_, i) => `<td>${10 + i}.0 ${i === 0 ? "100" : "0.0"}%£${i === 0 ? "1,356" : "0"}</td>`).join("");
  const [r] = parseArbworld(`<tr><td>Dec 27, 14:00 English Premier League Coventry — Chelsea</td>${cells}<td>£1,356</td></tr>`, CS_COLUMNS.length);
  assert.equal(r.odds.length, 19); assert.equal(r.odds[18], 28); assert.equal(r.total, 1356);
  assert.ok(ARB_PAGES.cs.endsWith("/correct-score"));
});
