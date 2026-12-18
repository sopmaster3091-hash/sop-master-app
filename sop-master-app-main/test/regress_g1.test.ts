import { test } from "node:test";
import assert from "node:assert/strict";
import { SupabaseRepo } from "../src/repo.ts";
import { parseScoreboard } from "../src/providers/espnOdds.ts";

test("upsert: dong khac tap cot duoc gui thanh nhieu lan, khong PGRST102", async () => {
  const bodies: string[] = [];
  const f = (async (_u: string, init: { body: string }) => { bodies.push(init.body); return new Response("", { status: 201 }); }) as unknown as typeof fetch;
  const repo = new SupabaseRepo("https://x.supabase.co", "k", f);
  await repo.upsertBaseline([{ match_id: "a", x: 1 }, { match_id: "b", x: 2, odds_bookmaker_opening: "DK" }, { match_id: "c", x: 3 }]);
  assert.equal(bodies.length, 2);
  for (const b of bodies) {
    const rows = JSON.parse(b) as Record<string, unknown>[];
    const keys = new Set(rows.map((r) => Object.keys(r).sort().join(",")));
    assert.equal(keys.size, 1);
  }
  assert.equal(bodies.map((b) => JSON.parse(b).length).reduce((a: number, b: number) => a + b, 0), 3);
});

test("ESPN: odds chua phan tu null khong lam sap", () => {
  const json = { events: [{ id: "1", date: "2026-12-13T15:00Z", competitions: [{ competitors: [
    { homeAway: "home", team: { displayName: "A" } }, { homeAway: "away", team: { displayName: "B" } }], odds: [null] }] }] };
  const ev = parseScoreboard(json);
  assert.equal(ev.length, 1);
  assert.deepEqual(ev[0].books, []);
});
