import { test } from "node:test";
import assert from "node:assert/strict";
import { openingColumns, pickOpeningOdds } from "../src/pipeline/openingOdds.ts";
import type { BookOdds } from "../src/providers/types.ts";

const full = (name: string, line: number, h: number, a: number): BookOdds => ({
  name, x12: { home: 1.59, draw: 4.17, away: 7.69 },
  ah: [{ line: 0.5, home: h, away: a }, { line: 1.5, home: 2.1, away: 1.7 }], ou: [{ line: 3, over: 0.94, under: 0.95 }, { line: 2.5, over: 1.5, under: 2.4 }],
});

test("keo mo cua: uu tien Saba, chon dong chap/tai-xiu co hai gia gan nhau nhat", () => {
  const o = pickOpeningOdds([full("Bet365", 0.5, 1.9, 1.9), full("Saba Sports", 0.5, 0.98, 0.99)])!;
  assert.equal(o.bookmaker, "Saba Sports");
  assert.deepEqual([o.handicap, o.oddsHome, o.oddsAway], [0.5, 0.98, 0.99]);
  assert.deepEqual([o.overunder, o.oddsOver, o.oddsUnder], [3, 0.94, 0.95]);
  assert.deepEqual(o.x12, { home: 1.59, draw: 4.17, away: 7.69 });
});

test("keo mo cua: khong co Saba thi lay nha cai day du nhat; thieu thi truong thi bu tu nha cai khac, ghi ro ten", () => {
  const onlyAh: BookOdds = { name: "Saba", ah: [{ line: -0.25, home: 1.9, away: 1.95 }], ou: [] };
  const o = pickOpeningOdds([onlyAh, { name: "Pinnacle", x12: { home: 2, draw: 3.4, away: 3.8 }, ah: [], ou: [{ line: 2.5, over: 1.9, under: 1.95 }] }])!;
  assert.equal(o.handicap, -0.25);
  assert.deepEqual(o.x12, { home: 2, draw: 3.4, away: 3.8 });
  assert.equal(o.overunder, 2.5);
  assert.equal(o.bookmaker, "Saba + Pinnacle");
  assert.equal(pickOpeningOdds([]), null);
  assert.equal(pickOpeningOdds([{ name: "X", ah: [], ou: [] }]), null);
});

test("cot ghi vao baseline_scans: chi them khoa co du lieu, khong ghi de bang null", () => {
  const c = openingColumns({ bookmaker: "Saba", handicap: null, oddsHome: null, oddsAway: null, overunder: 3, oddsOver: 1.94, oddsUnder: 1.95, x12: null }, "2026-12-07T23:00:00.000Z");
  assert.ok(!("handicap_opening" in c) && !("odds_1x2_home_opening" in c));
  assert.equal(c.overunder_opening, 3);
  assert.deepEqual([c.odds_over_opening, c.odds_under_opening], [0.94, 0.95]);   // gia thap phan 1.94 -> Hong Kong 0.94
  assert.equal(c.odds_bookmaker_opening, "Saba");
});

import { ApiFootball } from "./legacySource.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { runBaseline } from "../src/pipeline/baseline.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";
import { bet, fakeApiFootball } from "./fakeApiFootball.ts";

test("GD1 co kem ke mo cua: ghi 1X2 chau Au, chap, tai/xiu vao baseline; het kenh API thi van ghi tran, khong bia ke", async () => {
  const NOW = new Date("2026-12-05T23:00:00Z");
  const fd: typeof fetch = async (input) => {
    const code = String(input).match(/competitions\/(\w+)\/matches/)?.[1] ?? "";
    const up = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
    return new Response(JSON.stringify({ matches: code === "PL" ? [...epLeagueRaw(), ...up] : [] }), { status: 200 });
  };
  const FX = [{ id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T12:30:00+00:00" }];
  const saba = { name: "Saba", bets: [
    bet("Match Winner", [["Home", "1.59"], ["Draw", "4.17"], ["Away", "7.69"]]),
    bet("Asian Handicap", [["Home -0.5", "1.98"], ["Away +0.5", "1.99"]]),
    bet("Goals Over/Under", [["Over 3", "1.94"], ["Under 3", "1.95"]]),
  ] };
  const repo = new MemoryRepo(CLUBS);
  const api = fakeApiFootball({ fixtures: FX, books: { 7001: [saba] } });
  const rep = await runBaseline({ repo, providers: [new FootballData("t", fd)], now: NOW, leagues: ["EPL"], season: "2026", odds: new ApiFootball("k", api.fetch) });
  const b = repo.baselines.get("20261206_EPL_arsenal_everton")!;
  assert.deepEqual([b.odds_1x2_home_opening, b.odds_1x2_draw_opening, b.odds_1x2_away_opening], [1.59, 4.17, 7.69]);
  assert.deepEqual([b.handicap_opening, b.odds_home_opening, b.odds_away_opening], [-0.5, 0.98, 0.99]);
  assert.deepEqual([b.overunder_opening, b.odds_over_opening, b.odds_under_opening], [3, 0.94, 0.95]);
  assert.equal(b.odds_bookmaker_opening, "Saba");
  assert.equal(rep.openingOdds?.filled, 1);

  // Khong co khoa API-Football: GD1 chay nhu cu, khong co cot ke
  const repo2 = new MemoryRepo(CLUBS);
  const rep2 = await runBaseline({ repo: repo2, providers: [new FootballData("t", fd)], now: NOW, leagues: ["EPL"], season: "2026" });
  assert.equal(rep2.openingOdds, undefined);
  assert.equal(repo2.baselines.get("20261206_EPL_arsenal_everton")!.odds_1x2_home_opening, undefined);

  // Nguon chua co ke: van ghi tran, ke de trong
  const repo3 = new MemoryRepo(CLUBS);
  const rep3 = await runBaseline({ repo: repo3, providers: [new FootballData("t", fd)], now: NOW, leagues: ["EPL"], season: "2026", odds: new ApiFootball("k", fakeApiFootball({ fixtures: FX, books: {} }).fetch) });
  assert.equal(rep3.baselines, 1);
  assert.equal(rep3.openingOdds?.missing, 1);
  assert.equal(repo3.baselines.get("20261206_EPL_arsenal_everton")!.odds_1x2_home_opening, undefined);
});

test("GD1 ghi gia hien tai sau khi da tao tran (khoa ngoai tracking_snapshots)", async () => {
  const fd: typeof fetch = async (input) => new Response(JSON.stringify({ matches: String(input).includes("/PL/") ? [...epLeagueRaw(),
    { id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }] : [] }), { status: 200 });
  const api = new ApiFootball("k", fakeApiFootball({ fixtures: [{ id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T12:30:00+00:00" }], books: { 7001: [] } }).fetch);
  api.oddsForLeagueDate = async () => new Map([["7001", [{ name: "Saba", ah: [{ line: -0.75, home: 1.9, away: 1.95 }], ou: [], open: { ah: [{ line: -0.5, home: 1.93, away: 1.93 }], ou: [] } }]]]);
  const repo = new MemoryRepo(CLUBS), write = repo.upsertTracking.bind(repo);
  repo.upsertTracking = async (rows) => { for (const r of rows) assert.ok(repo.baselines.has(String(r.match_id)), "chua co tran trong baseline_scans"); await write(rows); };
  const rep = await runBaseline({ repo, providers: [new FootballData("t", fd)], now: new Date("2026-12-05T23:00:00Z"), leagues: ["EPL"], season: "2026", odds: api });
  assert.equal(repo.tracking.get("20261206_EPL_arsenal_everton")?.handicap_current, -0.75);
  assert.ok(!rep.openingOdds?.reasons.some((r) => r.includes("gia hien tai")));
});
