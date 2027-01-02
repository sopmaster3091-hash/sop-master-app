import { test } from "node:test";
import assert from "node:assert/strict";
import { henBuKeo, chayBuKeoDenHen } from "../src/bukeo.ts";
import { runCupFinals } from "../src/pipeline/cupFinals.ts";

test("hen cao bu: chua du 30 phut khong goi, den hen goi mot lan", async () => {
  let value: unknown = null, calls = 0;
  const fetchImpl = (async (_u: string, i: RequestInit = {}) => {
    if (i.method === "POST") { value = JSON.parse(String(i.body))[0].value; return new Response(null, { status: 201 }); }
    return new Response(JSON.stringify(value ? [{ value }] : []));
  }) as typeof fetch;
  const db = { url: "http://x", key: "k", fetchImpl }, t0 = new Date("2027-01-02T23:50:00Z");
  const at = (m: number) => new Date(t0.getTime() + m * 60000);
  const go = async () => { calls++; return { ok: true }; };
  await henBuKeo(db, t0);
  assert.equal(await chayBuKeoDenHen(db, at(29), go), false);
  assert.equal(await chayBuKeoDenHen(db, at(31), go), true);
  assert.equal(await chayBuKeoDenHen(db, at(36), go), false);
  assert.equal(calls, 1);
});

test("cup: ghi ti so hiep phu vao fixtures_cache va tinh doi di tiep", async () => {
  const saved: any[] = []; let refreshed = false;
  const repo = {
    baselinesSince: async () => [{ league_code: "C1", kickoff_time_gmt7: "2027-03-17T19:00:00Z" }],
    loadClubs: async () => [{ club_id: "x", club_name: "Xteam", league_code: "EPL" }, { club_id: "y", club_name: "Yteam", league_code: "EPL" }],
    loadAliases: async () => ({}), finishedFixtures: async () => [],
    upsertFixtures: async (r: any[]) => { saved.push(...r); }, refreshKnockoutTies: async () => (refreshed = true),
  };
  const src = { fixturesOnDate: async () => [{ provider: "livescore", providerFixtureId: "1", leagueCode: "C1", season: "2026", kickoffUtc: "2027-03-17T19:00:00Z", status: "FT", homeName: "Xteam", awayName: "Yteam", goalsHome: 1, goalsAway: 0, extra: { kind: "AET", finalHome: 2, finalAway: 0 } }] };
  const r = await runCupFinals({ repo: repo as any, sources: [src as any], now: new Date("2027-03-17T23:15:00Z"), season: "2026" });
  assert.equal(r.saved, 1); assert.equal(refreshed, true);
  assert.equal(saved[0].goals_home, 1); assert.equal(saved[0].et_goals_home, 2);
});
