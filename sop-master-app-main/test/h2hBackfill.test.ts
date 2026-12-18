import { test } from "node:test";
import assert from "node:assert/strict";
import { CSV_CLUBS, collectCsv, seasonCodes } from "../src/pipeline/h2hBackfill.ts";
import { isSeeded, mergeH2H, recentH2H } from "../src/pipeline/h2h.ts";

const it = (date: string) => ({ date, home: "a", away: "b", score: "0-0", competition: null });

test("CSV: ghep dung ten, doc ca nam 2 va 4 chu so, bo ten la", () => {
  const m = new Map();
  const n = collectCsv("\uFEFFDiv,Date,HomeTeam,AwayTeam,FTHG,FTAG\nE0,21/05/17,Hull,Tottenham,1,7\nE0,15/12/2016,Tottenham,Hull,3,0\nE0,01/01/17,Hull,Burnley,1,1\n", "EPL", "E0", new Map(), m);
  assert.equal(n, 2);
  assert.deepEqual(m.get("hull-city|tottenham-hotspur").map((x: { date: string }) => x.date), ["2017-05-21", "2016-12-15"]);
});
test("du 96 CLB, khong trung ma; ma mua", () => {
  const ids = Object.values(CSV_CLUBS).flatMap((x) => Object.values(x));
  assert.equal(ids.length, 96); assert.equal(new Set(ids).size, 96);
  assert.deepEqual(seasonCodes(2025, 2026), ["2526", "2627"]);
});
test("trung lech 1 ngay chi giu mot; lich su thieu duoc hoi lai sau 30 ngay", () => {
  assert.equal(mergeH2H([it("2025-12-21")], [it("2025-12-22")]).length, 1);
  const old = new Date(Date.now() - 40 * 86400_000).toISOString();
  assert.equal(isSeeded({ items: [], source: "api+results", updated_at: old }), false);
  assert.equal(isSeeded({ items: [], source: "api+results", updated_at: new Date().toISOString() }), true);
});
test("chi giu cac tran trong 3 nam", () => {
  const r = recentH2H([it("2025-04-27"), it("2023-12-15"), it("2023-12-02"), it("2017-05-21")], new Date("2026-12-15T00:00:00Z"));
  assert.deepEqual(r.map((x) => x.date), ["2025-04-27", "2023-12-15"]);
});
