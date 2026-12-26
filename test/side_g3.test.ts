// GD3 goc: gia goc + ky vong -> nhan E-08, goi y Tai goc, payload; thieu du lieu thi khong doi gi; KHONG dua vao Tang.
import test from "node:test";
import assert from "node:assert/strict";
import { extraForLockin, loadExtraInputs } from "../src/pipeline/sideMarkets.ts";
import type { SideDb } from "../src/pipeline/sideMarkets.ts";

const LINES = [{ kind: "CORNER", market: "OU", line: 9.5, a: 1.95, b: 1.91, bookmaker: "kqbd.mobi" }] as never;
const hist = (team: string, f: number, a: number) => Array.from({ length: 6 }, (_, i) => ({ team, match_date: `2026-11-${10 + i}`, opponent: "x", corners_for: f, corners_against: a }));
const db = (lines: unknown[], rows: unknown[]): SideDb => ({ upsertSide: async () => {}, upsertExtraSnapshots: async () => {}, snapshotsFor: async () => [], movementOf: async () => [], latestCornerLines: async () => lines as never, cornerHistory: async () => rows as never });
const b = { match_id: "20261219_EPL_a_b", kickoff_time_gmt7: "2026-12-19T15:00:00+00:00", league_code: "EPL", home_team: "A", away_team: "B" };

test("loadExtraInputs: co gia + du lich su -> ky vong goc; thieu lich su -> corners null; khong co gia -> null", async () => {
  const ok = await loadExtraInputs(db(LINES as never, [...hist("a", 7, 4), ...hist("b", 5, 5)]), b, { home: "a", away: "b" });
  assert.ok(ok && ok.corners && ok.corners.home > 3 && ok.corners.away > 3 && ok.lines.length === 1);
  const noHist = await loadExtraInputs(db(LINES as never, hist("a", 7, 4)), b, { home: "a", away: "b" });
  assert.equal(noHist!.corners, null);
  assert.equal(await loadExtraInputs(db([], []), b, { home: "a", away: "b" }), null);
});

test("extraForLockin: khong co du lieu goc -> khong them ma/nhan (GD3 chay nhu cu)", () => {
  assert.deepEqual(extraForLockin({ ccri: 9, spReview: true, extra: null }), { codes: [], labels: [], payload: null, spCorner: null });
  assert.deepEqual(extraForLockin({ ccri: 9, spReview: true, extra: { lines: [], corners: null } }).codes, []);
});

test("extraForLockin: co gia + ky vong -> payload tham khao, SP_Edge xem xet co goi y Tai goc, E-08 khi CCRI cao", () => {
  const r = extraForLockin({ ccri: 8, spReview: true, extra: { lines: LINES, corners: { home: 6.5, away: 5.5 } } });
  assert.deepEqual(r.codes, ["E-08"]);
  assert.ok(r.labels.some((l) => /SP_EDGE XEM XET\] Tai goc tot nhat CORNER_OU_OVER_9.5/.test(l)));
  assert.match(String(r.payload!.note), /chua vao Tang/);
  assert.equal(r.spCorner!.market_code, "CORNER_OU_OVER_9.5");
  const cold = extraForLockin({ ccri: 5, spReview: false, extra: { lines: LINES, corners: { home: 6.5, away: 5.5 } } });
  assert.deepEqual([cold.codes, cold.labels], [[], []]);
  assert.ok((cold.payload!.top as unknown[]).length > 0);
});

test("co gia goc nhung thieu ky vong: bao thieu, khong sinh ung vien", () => {
  const r = extraForLockin({ ccri: 5, spReview: true, extra: { lines: LINES, corners: null } });
  assert.deepEqual(r.payload!.top, []); assert.deepEqual(r.payload!.missing, ["co gia goc nhung thieu ky vong GD1"]);
  assert.ok(r.labels.some((l) => /chua co gia goc de xem xet/.test(l)));
});

test("loadExtraInputs: nghieng goc theo xG nen (chu nha manh hon -> goc nha > goc khach); thieu xG nen -> khong nghieng", async () => {
  const rows = [...hist("a", 5.4, 5.25), ...hist("b", 5.25, 5.4)];
  const strong = await loadExtraInputs(db(LINES as never, rows), { ...b, xg_home_baseline: "2.1", xg_away_baseline: "0.73" }, { home: "a", away: "b" });
  const plain = await loadExtraInputs(db(LINES as never, rows), b, { home: "a", away: "b" });
  assert.ok(strong!.corners!.home - strong!.corners!.away > 1.5);
  assert.ok(Math.abs(plain!.corners!.home - plain!.corners!.away) < 0.5);
  assert.ok(Math.abs(strong!.corners!.home + strong!.corners!.away - (plain!.corners!.home + plain!.corners!.away)) < 1e-9);
});
