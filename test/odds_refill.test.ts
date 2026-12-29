import test from "node:test";
import assert from "node:assert/strict";
import { missingGroups, refillColumns, ODDS_COLUMNS } from "../src/pipeline/oddsRefill.ts";

const odds = { bookmaker: "B", handicap: -0.5, oddsHome: 1.9, oddsAway: 1.95, overunder: 2.5, oddsOver: 1.85, oddsUnder: 2, x12: { home: 2.1, draw: 3.2, away: 3.4 } };
const full = Object.fromEntries(ODDS_COLUMNS.map((c) => [c, 1]));

test("du keo: khong ghi gi", () => {
  assert.deepEqual(missingGroups(full), []);
  assert.deepEqual(refillColumns(full, odds, "t"), {});
});
test("thieu tai/xiu: chi dien tai/xiu, giu nguyen loai da co", () => {
  const row = { ...full, overunder_opening: null, odds_opening_at: "cu", odds_bookmaker_opening: "A" };
  assert.deepEqual(Object.keys(refillColumns(row, odds, "t")).sort(), ["odds_over_opening", "odds_under_opening", "overunder_opening"]);
});
test("nguon van khong co loai dang thieu: khong ghi", () => {
  assert.deepEqual(refillColumns({ ...full, odds_1x2_home_opening: null }, { ...odds, x12: null }, "t"), {});
});
