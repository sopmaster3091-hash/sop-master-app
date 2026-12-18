// Hoi quy: run-baseline.ts khong truyen minGames -> d.minGames undefined -> "n >= undefined" luon false -> khong bao gio dung xG that.
// Co Elo + phong do (nhu moi truong that) thi nhanh Elo tinh bang ban thang va ra "goals_based" du team_xg_history da du xG.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EloTable } from "../src/pipeline/elo.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { runBaseline } from "../src/pipeline/baseline.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";

const NOW = new Date("2026-12-05T23:00:00Z");
const upcoming = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
const fd = (): typeof fetch => async (input) => {
  const code = /competitions\/(\w+)\/matches/.exec(String(input))?.[1] ?? "";
  return new Response(JSON.stringify({ matches: code === "PL" ? [...epLeagueRaw(), ...upcoming] : [] }), { status: 200 });
};
const elo = () => new EloTable(JSON.parse(readFileSync(new URL("../data/clubelo.json", import.meta.url), "utf8")));
const form = (team: string, opp: string) => Array.from({ length: 10 }, (_, i) => ({ date: `2026-11-${String(i + 10).padStart(2, "0")}`, opponent: opp, gf: 1, ga: 1, atHome: i % 2 === 0, competition: "Premier League" }));
const lsFx = { provider: "livescore" as const, providerFixtureId: "1", leagueCode: "EPL" as const, season: "2026", kickoffUtc: "2026-12-06T12:30:00Z", status: "NS" as const, homeName: "Arsenal", awayName: "Everton", goalsHome: null, goalsAway: null };
const h2hExtra = { quota: () => ({ remaining: null, used: 0 }), fixturesOnDate: async () => [lsFx], teamIdsFor: async () => new Map(), headToHead: async () => [], form: async () => ({ home: form("Arsenal", "Chelsea"), away: form("Everton", "Chelsea") }) };

class XgRepo extends MemoryRepo {
  rows: { team: string; date: string; opponent: string; xg: number; xga: number; spXg: number | null; spXga: number | null }[] = [];
  async loadXgHistory() { return this.rows; }
}
const xgGames = (team: string, opp: string, n: number) => Array.from({ length: n }, (_, i) => ({ team, date: `2026-11-${String(i + 1).padStart(2, "0")}`, opponent: opp, xg: 1.4, xga: 1.1, spXg: 0.3, spXga: 0.2 }));

async function run(nGames: number, extra: Record<string, unknown> = {}) {
  const repo = new XgRepo(CLUBS);
  repo.rows = [...xgGames("Arsenal", "Everton", nGames), ...xgGames("Everton", "Arsenal", nGames)];
  await runBaseline({ repo, providers: [new FootballData("t", fd())], now: NOW, leagues: ["EPL"], season: "2026", elo: elo(), h2hExtra, ...extra } as never);
  return repo.baselines.get("20261206_EPL_arsenal_everton")!;
}

test("GD1: du xG that (>= 6 tran moi doi) + co Elo/phong do + KHONG truyen minGames -> xg_manual", async () => {
  const row = await run(8);
  assert.equal(row.xg_source, "xg_manual");
});

test("GD1: thieu xG (< 6 tran) -> van lui ve goals_based", async () => {
  const row = await run(3);
  assert.equal(row.xg_source, "goals_based");
});

test("GD1: truyen minGames tuong minh van duoc ton trong", async () => {
  assert.equal((await run(4, { minGames: 4 })).xg_source, "xg_manual");
});
