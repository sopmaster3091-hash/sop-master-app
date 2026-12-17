// CT6 o GD3: he so dong luc phai vao xG truoc khi chon keo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMotivation } from "../src/pipeline/motivationTrigger.ts";
import type { MotivationReport } from "../src/pipeline/motivationTrigger.ts";
import { evaluateMatch } from "../src/pipeline/lockin.ts";

const lineup = (p: string) => ({ formation: "4-4-2", subs: [], starters: Array.from({ length: 11 }, (_, i) => ({ id: `${p}${i}`, name: `${p}${i}`, pos: i ? "D" : "G", grid: null })) });
const run = (motivation?: MotivationReport) => evaluateMatch({
  b: { match_id: "m", xg_home_baseline: 1.5, xg_away_baseline: 1.0, xg_source: "real" } as never,
  lineups: { home: lineup("h"), away: lineup("a") } as never, consensus: null, tracking: null, homeClub: "h", awayClub: "a", log: [],
  kickoff: new Date("2026-12-19T15:00:00Z"), stakes: { t1: 45, t2: 35, t3: 15, t4: 5, halted: false, tier3Strict: false }, d6: { home: false, away: false }, motivation,
}).fields.lockin_payload as { lambda_after: { h: number; a: number } };

test("GD3 nhan cong thuc 6 vao xG", () => {
  const m = { status: "OK", source: null, note: "", home: { factor: 1.15 }, away: { factor: 1 } } as unknown as MotivationReport;
  const before = run().lambda_after, after = run(m).lambda_after;
  assert.deepEqual(after, applyMotivation(before, m));
  assert.ok(after.h > before.h);
});
