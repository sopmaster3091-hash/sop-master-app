import { test } from "node:test";
import assert from "node:assert/strict";
import { styleSnapshots } from "../extra/clubStyle.ts";
import { cornerRowsFromMatch, parseFdCornerCsv } from "../extra/history.ts";

test("lich su goc ghi san va ban thang", () => {
  const [m] = parseFdCornerCsv("Date,HomeTeam,AwayTeam,FTHG,FTAG,HC,AC\n01/12/2026,A,B,3,1,7,2");
  const [h, a] = cornerRowsFromMatch(m, (n) => n);
  assert.deepEqual([h.is_home, h.goals_for, h.goals_against], [true, 3, 1]);
  assert.deepEqual([a.is_home, a.goals_for, a.goals_against], [false, 1, 3]);
});

test("phong cach: chi danh dau CLB lech bat thuong so voi giai", () => {
  const teams = Array.from({ length: 10 }, (_, i) => `T${i}`);
  const rows = teams.flatMap((team) => ["08-15", "09-01", "09-15", "10-01", "10-15", "11-01", "11-08", "11-15", "11-22", "11-29"].map((d) => ({
    team, match_date: `2026-${d}`, corners_for: team === "T0" && d.startsWith("11") ? 14 : 5, corners_against: 5, goals_for: 1, goals_against: 1,
  })));
  const out = styleSnapshots(rows, new Map(teams.map((t) => [t, "EPL"])), new Date("2026-12-05T00:00:00Z"));
  assert.equal(out.length, 10);
  assert.deepEqual(out.filter((r) => r.flags.length).map((r) => [r.club_id, r.flags[0].metric]), [["T0", "corners_for"]]);
});
