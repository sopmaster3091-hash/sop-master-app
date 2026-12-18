import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeFootballData } from "../src/providers/footballData.ts";
import { toNorm } from "../src/providers/sportApi.ts";

test("keo tinh 90 phut: luan luu lay regularTime; SportAPI AET de trong", () => {
  const m = (score: object) => normalizeFootballData({ id: 1, utcDate: "2026-12-06T12:00:00Z", status: "FINISHED", homeTeam: { name: "a" }, awayTeam: { name: "b" }, score } as never, "EPL", "2026");
  assert.equal(m({ duration: "PENALTY_SHOOTOUT", fullTime: { home: 7, away: 6 }, regularTime: { home: 1, away: 1 } }).goalsHome, 1);
  assert.equal(m({ duration: "EXTRA_TIME", fullTime: { home: 2, away: 1 } }).goalsHome, null);
  assert.equal(m({ duration: "REGULAR", fullTime: { home: 2, away: 1 } }).goalsHome, 2);
  const s = (status: string) => toNorm({ id: 1, status, home_score: 3, away_score: 1, home_team: "a", away_team: "b", kickoff_utc: "2026-12-06T12:00:00Z" } as never, "C1", "2026");
  assert.equal(s("AET").goalsHome, null); assert.equal(s("FT").goalsHome, 3);
});
