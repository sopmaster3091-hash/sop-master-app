import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFotmobMatchStyle } from "../scripts/step1-fetch-raw-xg-fotmob.ts";

// So lieu theo tab Stats cua tran Liverpool 2-1 Tottenham (FotMob, 20/12/2026): moi muc [nha, khach].
const grp = (title: string, stats: unknown[]) => ({ title, stats });
const props = (groups: unknown[]) => ({ content: { stats: { Periods: { All: { stats: groups, attackingZones: "giu nguyen trong raw" } } } } });
const liverpool = [
  grp("Top stats", [
    { key: "BallPossesion", title: "Ball possession", stats: [47, 53] },
    { key: "expected_goals", title: "Expected goals (xG)", stats: [1.65, 1.34] },
    { key: "total_shots", title: "Total shots", stats: [21, 18] },
    { key: "ShotsOnTarget", title: "Shots on target", stats: [7, 7] },
    { key: "touches_opp_box", title: "Touches in opposition box", stats: [34, 36] },
    { key: "big_chance", title: "Big chances", stats: [4, 3] },
    { key: "corners", title: "Corners", stats: [7, 5] },
  ]),
  grp("Shots", [{ key: "ShotsInsideBox", title: "Shots inside box", stats: [14, 11] }, { key: "ShotsOutsideBox", title: "Shots outside box", stats: [7, 7] }]),
  grp("Passes", [
    { key: "passes", title: "Passes", stats: [440, 489] },
    { key: "own_half_passes", title: "Own half", stats: [155, 235] },
    { key: "opp_half_passes", title: "Opposition half", stats: [211, 189] },
    { key: "long_balls_accurate", title: "Accurate long balls", stats: ["20 (44%)", "17 (49%)"] },
    { key: "accurate_crosses", title: "Accurate crosses", stats: ["3 (19%)", "5 (26%)"] },
    { key: "offsides", title: "Offsides", stats: [2, 1] },
  ]),
  grp("Defense", [{ key: "x", title: "Tackles", stats: [11, 16] }, { key: "interceptions", title: "Interceptions", stats: [10, 10] }, { key: "clearances", title: "Clearances", stats: [28, 27] }]),
  grp("Discipline", [{ key: "fouls", title: "Fouls committed", stats: [13, 13] }]),
];

test("parseFotmobMatchStyle: kiem soat bong, cu sut, vong cam, chuyen, chan; qua tat thanh cong + % -> uoc tong so qua tat", () => {
  const r = parseFotmobMatchStyle(props(liverpool))!;
  assert.deepEqual([r.home.possession, r.away.possession, r.home.shots, r.away.shots, r.home.shots_inside_box, r.away.shots_inside_box], [47, 53, 21, 18, 14, 11]);
  assert.deepEqual([r.home.touches_opp_box, r.away.touches_opp_box, r.home.passes_opp_half, r.away.passes_opp_half, r.home.corners, r.away.corners], [34, 36, 211, 189, 7, 5]);
  assert.deepEqual([r.home.crosses, r.home.crosses_pct, r.home.crosses_total, r.away.crosses, r.away.crosses_pct, r.away.crosses_total], [3, 19, 16, 5, 26, 19]);   // 3/0.19 = 15.8 -> 16; 5/0.26 = 19.2 -> 19
  assert.deepEqual([r.home.long_balls, r.home.long_balls_pct, r.home.tackles, r.away.clearances, r.home.fouls], [20, 44, 11, 27, 13]);
  assert.equal(r.home.xg, 1.65);
  assert.ok((r.raw as { attackingZones: string }).attackingZones === "giu nguyen trong raw");   // khoi goc duoc giu de doc muc Attacking zones sau
});

test("parseFotmobMatchStyle: muc nao thieu thi null (khong doan); tran khong co thong ke -> null", () => {
  const r = parseFotmobMatchStyle(props([grp("Top stats", [{ key: "BallPossesion", title: "Ball possession", stats: [60, 40] }])]))!;
  assert.equal(r.home.possession, 60);
  assert.equal(r.home.shots, null);
  assert.equal(r.home.crosses, null);
  assert.equal(r.home.crosses_total, undefined);                         // khong co muc qua tat thi khong tao tong
  assert.equal(parseFotmobMatchStyle(props([])), null);
  assert.equal(parseFotmobMatchStyle({}), null);
  assert.equal(parseFotmobMatchStyle(props([grp("x", [{ key: "fouls", title: "Fouls committed", stats: [1, 2] }])])), null);   // co phat nhung khong co kiem soat bong / cu sut
});

test("parseFotmobMatchStyle: % = 0 thi khong chia (tong qua tat null)", () => {
  const r = parseFotmobMatchStyle(props([grp("Passes", [{ key: "accurate_crosses", title: "Accurate crosses", stats: ["0 (0%)", "2 (10%)"] }, { key: "BallPossesion", title: "Ball possession", stats: [50, 50] }])]))!;
  assert.deepEqual([r.home.crosses, r.home.crosses_total, r.away.crosses_total], [0, null, 20]);
});
