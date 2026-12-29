import { test } from "node:test";
import assert from "node:assert/strict";
import { fotmobLeagueName, selectXgMatches, FOTMOB_CUPS } from "../src/pipeline/xgMatches.ts";
import { pendingRefs, xgRowsFromMatch } from "../src/pipeline/xgIngest.ts";

const m = (id: string, home: string, away: string) => ({ id, home, away, date: "2026-12-01", pageUrl: `/matches/${id}` });
const known = new Set(["Arsenal", "Chelsea"]);
const pick = () => selectXgMatches([{ league: "FA_CUP", m: m("1", "Arsenal", "Wrexham") }, { league: "FA_CUP", m: m("2", "Barnet", "Wrexham") }, { league: "EPL", m: m("3", "Arsenal", "Chelsea") }],
  (n) => (known.has(n) ? n : null), "2026-07-01").matches;

test("cup: giu tran co it nhat 1 CLB thuoc 166, chi ghi dong cho CLB do", () => {
  const r = pick();
  assert.deepEqual(r.map((x) => x.matchId).sort(), ["1", "3"]);
  const cup = r.find((x) => x.matchId === "1")!;
  assert.equal(cup.outside, "away");
  const rows = xgRowsFromMatch(cup, { homeXg: 3, awayXg: 0.2, homeSpXg: 0, awaySpXg: 0 });
  assert.deepEqual(rows.map((x) => [x.team, x.opponent]), [["Arsenal", "Wrexham"]]);
});

test("tran can lay: cup da co xG thi bo; nap bu thi lay ca tran cu", () => {
  const all = pick(), done = new Set(["3"]), o = { cutoff: "2026-12-20", backfill: false };
  assert.equal(pendingRefs(all, done, new Set(), o).length, 0);
  assert.deepEqual(pendingRefs(all, done, new Set(), { ...o, backfill: true }).map((x) => x.matchId), ["1"]);
  assert.equal(pendingRefs(all, done, new Set(["Arsenal|2026-12-01"]), { ...o, backfill: true }).length, 0);
});

test("kiem ten giai cup", () => {
  assert.ok(FOTMOB_CUPS.EFL_CUP.name.test(fotmobLeagueName({ details: { name: "EFL Cup" } })));
  assert.ok(!FOTMOB_CUPS.FA_CUP.name.test(fotmobLeagueName({ details: { name: "Championship" } })));
});
