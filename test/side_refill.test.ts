import test from "node:test";
import assert from "node:assert/strict";
import { missingSide, refillSide } from "../src/pipeline/sideRefill.ts";
import { parseKqbdText } from "../extra/kqbdCorners.ts";

const MID = "20261219_EPL_brentford_newcastle-united";
const base = { match_id: MID, kickoff_time_gmt7: "2026-12-19T12:30:00+00:00", league_code: "EPL", home_team: "Brentford", away_team: "Newcastle United" };
const repo = { baselinesSince: async () => [base], loadClubs: async () => [], loadAliases: async () => ({}) } as never;
const rows = parseKqbdText("19/12 19:30 Brentford Newcastle United Kèo góc Kèo góc Tài xỉu góc 1 0.86 0.96 10 0.88 u 0.92");
function run(have: Record<string, unknown>) {
  const side: Record<string, unknown>[] = [], calls = { corner: 0 };
  const db = { upsertSide: async (r: Record<string, unknown>) => { side.push(r); }, upsertExtraSnapshots: async () => {}, snapshotsFor: async () => [], movementOf: async () => [] };
  return refillSide({ repo, db, now: new Date("2026-12-19T00:15:00Z"), toMs: Date.parse("2026-12-19T23:59:00Z"), have: new Map([[MID, { match_id: MID, ...have }]]),
    fetchRows: async () => { calls.corner++; return { rows, fetchedChars: 9999 }; } }).then((rep) => ({ rep, side, calls }));
}

test("thieu goc: cao bu va chi ghi cot goc", async () => {
  assert.equal(missingSide(undefined).length, 2);
  const { rep, side } = await run({});
  assert.equal(rep.corners, 1);
  assert.ok(side.some((r) => r.corner_ou_line === 10));
  assert.ok(side.every((r) => Object.keys(r).every((k) => !k.startsWith("card_"))));
});

test("du goc: khong goi nguon", async () => {
  const { side, calls } = await run({ corner_handicap_line: 1, corner_ou_line: 10 });
  assert.deepEqual([calls.corner, side.length], [0, 0]);
});
