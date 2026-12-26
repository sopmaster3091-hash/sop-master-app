import { test } from "node:test";
import assert from "node:assert/strict";
import { FootballData } from "../src/providers/footballData.ts";
import { runBaseline } from "../src/pipeline/baseline.ts";
import { sideFormOf, type FormMatch } from "../src/pipeline/form.ts";
import { EloTable } from "../src/pipeline/elo.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";

const NOW = new Date("2026-12-05T23:00:00Z");
const g = (date: string, gf: number, ga: number): FormMatch => ({ date, opponent: "Leeds United", gf, ga, atHome: true, competition: "England FA Cup" });

test("sideFormOf: 5 tran moi nhat truoc, T/H/B theo ti so, TB ban thang/thua lam tron 2 so; rong -> null", () => {
  const games = [g("2026-11-01", 0, 3), g("2026-11-20", 2, 1), g("2026-11-18", 1, 1), g("2026-11-15", 0, 2), g("2026-11-12", 3, 0), g("2026-11-10", 1, 0)];
  const f = sideFormOf(games)!;
  assert.deepEqual(f.results, ["W", "D", "L", "W", "W"]);       // 20/11, 18/11, 15/11, 12/11, 10/11; tran 01/11 bi cat
  assert.equal(f.gf, 1.4); assert.equal(f.ga, 0.8);
  assert.equal(sideFormOf([]), null);
});

const upcoming = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
const fdFetch = (map: Record<string, unknown[]>): typeof fetch => (async (url: string) => {
  const code = /competitions\/(\w+)\//.exec(String(url))?.[1] ?? "";
  return new Response(JSON.stringify({ matches: map[code] ?? [] }), { status: 200 });
}) as never;

test("GD1: ghi phong do 5 tran vao match_side_markets (form_home/away + gf/ga); doi thieu du lieu thi KHONG ghi cot do; loi bang khong lam hong GD1", async () => {
  const elo = new EloTable({ asOf: "x", clubs: [["ENG", "Arsenal", 2000], ["ENG", "Everton", 1600], ["ENG", "Leeds", 1700]] });
  const home = [g("2026-11-20", 2, 1), g("2026-11-18", 1, 1), g("2026-11-15", 0, 2), g("2026-11-12", 3, 0), g("2026-11-10", 1, 0), g("2026-11-05", 4, 0)];
  const h2hExtra = { fixturesOnDate: async () => [{ providerFixtureId: "1", homeName: "Arsenal", awayName: "Everton", kickoffUtc: "2026-12-06T15:00:00.000Z" }], headToHead: async () => [], form: async () => ({ home, away: [] }) };
  const repo = new MemoryRepo(CLUBS) as MemoryRepo & { side: Record<string, unknown>[]; upsertSideForm?: (r: Record<string, unknown>[]) => Promise<void> };
  repo.side = [];
  repo.upsertSideForm = async (rows) => { repo.side.push(...rows); };
  const rep = await runBaseline({ repo, providers: [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), ...upcoming] }))], now: NOW, leagues: ["EPL"], season: "2026", elo, h2hExtra } as never);
  assert.equal(repo.side.length, 1);
  const r = repo.side[0];
  assert.equal(r.match_id, "20261206_EPL_arsenal_everton");
  assert.deepEqual(r.form_home, ["W", "D", "L", "W", "W"]);
  assert.deepEqual([r.form_home_gf, r.form_home_ga], [1.4, 0.8]);
  assert.ok(!("form_away" in r) && !("form_away_gf" in r), "doi khach khong co phong do thi khong ghi de");
  assert.deepEqual([rep.sideForm?.written, rep.sideForm?.error], [1, undefined]);

  // Bang match_side_markets chua co (chua chay migration): ghi loi vao bao cao, GD1 van xong.
  const bad = new MemoryRepo(CLUBS) as MemoryRepo & { upsertSideForm?: () => Promise<void> };
  bad.upsertSideForm = async () => { throw new Error("relation does not exist"); };
  const rep2 = await runBaseline({ repo: bad, providers: [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), ...upcoming] }))], now: NOW, leagues: ["EPL"], season: "2026", elo, h2hExtra } as never);
  assert.match(String(rep2.sideForm?.error), /does not exist/);
  assert.equal(rep2.baselines, 1);
});
