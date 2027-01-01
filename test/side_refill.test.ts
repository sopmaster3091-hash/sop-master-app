import test from "node:test";
import assert from "node:assert/strict";
import { missingSide, refillSide } from "../src/pipeline/sideRefill.ts";
import { CardOddsApi } from "../extra/cardOddsApi.ts";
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

test("goc tu OddsPapi: chi dung bang da tai cho the, khong goi them", async () => {
  const urls: string[] = [];
  const price = (v: number) => ({ players: { "0": { price: v, active: true } } });
  const api = new CardOddsApi("", "k", (async (u: string) => {
    urls.push(u);
    const body = u.includes("/markets") ? [{ marketId: 1, marketName: "Corners Over Under", marketType: "totals-corners", period: "fulltime", handicap: 10.5, outcomes: [{ outcomeId: 1, outcomeName: "Over" }, { outcomeId: 2, outcomeName: "Under" }] }]
      : u.includes("participants") ? { 5: "Brentford", 6: "Newcastle United" }
      : [{ startTime: new Date(Date.now() + 3600_000).toISOString(), participant1Id: 5, participant2Id: 6, bookmakerOdds: { pinnacle: { markets: { 1: { outcomes: { 1: price(1.9), 2: price(1.9) } } } } } }];
    return new Response(JSON.stringify(body));
  }) as typeof fetch, 0, ["pinnacle"]);
  const m = { league: "EPL", home: ["Brentford"], away: ["Newcastle United"] };
  assert.deepEqual(await api.cornersFor(m), { main: null, hcp: null });
  assert.equal(urls.length, 0);
  await api.forMatch(m);
  assert.deepEqual(await api.cornersFor(m), { main: { line: 10.5, a: 1.9, b: 1.9 }, hcp: null });
  assert.equal(urls.filter((u) => u.includes("odds-by-tournaments")).length, 1);
});

test("danh sach OddsPapi da luu: khong tai lai; chi tai khi gap ma moi, va chi mot lan", async () => {
  const store = new Map<string, unknown>([["participants?sportId=10", { 5: "Brentford" }], ["markets?sportId=10", []]]);
  const urls: string[] = [];
  const board = [{ startTime: new Date(Date.now() + 3600_000).toISOString(), participant1Id: 5, participant2Id: 6, bookmakerOdds: {} }];
  const run = async () => {
    const api = new CardOddsApi("", "k", (async (u: string) => { urls.push(u); return new Response(JSON.stringify(u.includes("participants") ? { 5: "Brentford" } : board)); }) as typeof fetch, 0, ["pinnacle"]);
    api.cache = { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); } };
    await api.forMatch({ league: "EPL", home: ["Brentford"], away: ["Newcastle United"] });
  };
  await run(); await run();
  assert.equal(urls.filter((u) => u.includes("participants")).length, 1);
  assert.equal(urls.filter((u) => u.includes("/markets")).length, 0);
});
