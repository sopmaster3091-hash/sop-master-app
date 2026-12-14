import test from "node:test";
import assert from "node:assert/strict";
import { runBaseline, dedupeFixtureRows } from "../src/pipeline/baseline.ts";
import { FreeSources } from "../src/providers/freeSources.ts";
import { parseBongdaMatchPage, malayToDecimal } from "../src/providers/bongdaInfo.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { MemoryRepo, CLUBS } from "./helpers.ts";
import type { NormFixture, OddsProvider, FixtureProvider } from "../src/providers/types.ts";
import type { EspnEvent } from "../src/providers/espnOdds.ts";

const NOW = new Date("2026-12-05T23:00:00Z");   // GD1 23:00Z -> quet ngay UTC 6/12
const fx = (id: string, league: string, h: string, a: string, ko: string): NormFixture => ({ provider: "livescore", providerFixtureId: id, leagueCode: league as never, season: "2026", kickoffUtc: ko, status: "NS", homeName: h, awayName: a, goalsHome: null, goalsAway: null });
const none = async () => new Response(JSON.stringify({ matches: [] }), { status: 200 });
const odds = (list: NormFixture[]): OddsProvider & FixtureProvider => ({
  name: "livescore", covers: () => false, fixturesForSeason: async () => [], fixturesOnDate: async (l) => list.filter((f) => f.leagueCode === l),
  oddsForFixture: async () => [], oddsForLeagueDate: async () => new Map(), fixtureDetails: async () => [], quota: () => ({ used: 0, limit: 0, resetAt: null }) as never,
});

test("GD1: giai nguon theo mua khong phu (C2) van co tran nho lich theo ngay UTC cua LiveScore/ESPN", async () => {
  const repo = new MemoryRepo(CLUBS);
  const rep = await runBaseline({ repo, providers: [new FootballData("t", none as never)], now: NOW, leagues: ["C2"], season: "2026", odds: odds([fx("1", "C2", "Olympique Lyonnais", "Marseille", "2026-12-06T17:45:00Z")]) });
  assert.equal(rep.baselines, 1);
  assert.ok([...repo.baselines.keys()].some((k) => k.startsWith("20261206_C2_")));
});

test("GD1: BongdaInfo lap cho trong khi cac nguon khac khong co tran; giai suy tu CLB (duy nhat C2)", async () => {
  const repo = new MemoryRepo(CLUBS);
  const bd = { name: "bongdainfo", eventsOnUtcDate: async (_l: string, d: string): Promise<EspnEvent[]> => d === "2026-12-06" ? [
    { id: "bdi:1", homeName: "Lyon", awayName: "Marseille", kickoffUtc: "2026-12-06T17:45:00.000Z", books: [] },
    { id: "bdi:2", homeName: "Ten La", awayName: "Doi La", kickoffUtc: "2026-12-06T17:45:00.000Z", books: [] }] : [] };
  const rep = await runBaseline({ repo, providers: [new FootballData("t", none as never)], now: NOW, leagues: ["C2"], season: "2026", odds: odds([]), extraSchedule: bd as never });
  assert.equal(rep.baselines, 1);
});

test("GD1: cung tran o nhieu nguon (ten khac nhau) chi tinh mot", async () => {
  const repo = new MemoryRepo(CLUBS);
  const bd = { name: "bongdainfo", eventsOnUtcDate: async (): Promise<EspnEvent[]> => [{ id: "bdi:1", homeName: "Lyon", awayName: "Marseille", kickoffUtc: "2026-12-06T17:30:00.000Z", books: [] }] };
  const rep = await runBaseline({ repo, providers: [new FootballData("t", none as never)], now: NOW, leagues: ["C2"], season: "2026", odds: odds([fx("1", "C2", "Olympique Lyonnais", "Marseille", "2026-12-06T17:45:00Z")]), extraSchedule: bd as never });
  assert.equal(rep.baselines, 1); assert.equal(rep.fixturesSynced, 1);
  const r = (id: string, ko: string) => ({ provider: "x", provider_fixture_id: id, league_code: "C2", season: "2026", kickoff_utc: ko, status: "NS", home_name: "A", away_name: "B", home_club_id: "a", away_club_id: "b", goals_home: null, goals_away: null });
  assert.equal(dedupeFixtureRows([r("1", "2026-12-06T10:00:00Z"), r("2", "2026-12-06T11:00:00Z"), r("3", "2026-12-06T20:00:00Z")] as never).length, 2);
});

test("FreeSources.fixturesOnDate: LiveScore va ESPN song song, tran chi ESPN co duoc them vao, tran trung khong lap", async () => {
  const ls = { fixturesOnDate: async () => [fx("1", "C2", "Arsenal", "Chelsea", "2026-12-06T17:45:00Z")] };
  const ev = (id: string, h: string, a: string, ko: string): EspnEvent => ({ id, homeName: h, awayName: a, kickoffUtc: ko, books: [] });
  const espn = { eventsOnUtcDate: async () => [ev("e1", "Arsenal", "Chelsea", "2026-12-06T17:45:00.000Z"), ev("e2", "Lyon", "Lille", "2026-12-06T20:00:00.000Z"), ev("e3", "Cu", "Xua", "2026-12-06T01:00:00.000Z")] };
  const free = new FreeSources(ls as never, espn as never, [], () => Date.parse("2026-12-06T00:00:00Z"));
  const out = await free.fixturesOnDate("C2", "2026", "2026-12-06");
  assert.deepEqual(out.map((f) => f.providerFixtureId), ["1", "espn:e2", "espn:e3"]);
  const lsDown = { fixturesOnDate: async () => { const { ProviderError } = await import("../src/providers/types.ts"); throw new ProviderError("livescore", "http", "sap"); } };
  const only = await new FreeSources(lsDown as never, espn as never, [], () => 0).fixturesOnDate("C2", "2026", "2026-12-06");
  assert.equal(only.length, 3, "LiveScore loi thi van co lich ESPN");
});

// Dung lai van ban NHIN THAY tren trang chi tiet SBOBET (anh 14/12/2026): HDP, T/X, 1x2; cot sau cung la truc tuyen.
const PAGE = `<table><tr><td>HDP</td><td>0.95</td><td>0</td><td>0.95</td><td><script>document.write(oTool.changePL(_oddsType,0.83, true))</script></td><td>0</td><td>-0.93</td></tr>
<tr><td>T/X</td><td>-0.93</td><td>2.5</td><td>0.80</td><td>0.90</td><td>2/2.5</td><td>0.98</td></tr><tr><td>1x2</td><td>2.56</td><td>3.12</td><td>2.56</td><td>2.58</td><td>2.98</td><td>2.64</td></tr></table>`;

test("BongdaInfo trang chi tiet SBOBET: doi kieu Malay/HK, chap theo doi nha, T/X, 1X2 truc tuyen", () => {
  const b = parseBongdaMatchPage(PAGE)!;
  assert.equal(b.ah[0].line, 0); assert.equal(b.ah[0].home, 1.83); assert.ok(Math.abs(b.ah[0].away - 2.0753) < 1e-3);
  assert.equal(b.ou[0].line, 2.25); assert.equal(b.ou[0].over, 1.9); assert.equal(b.ou[0].under, 1.98);
  assert.deepEqual(b.x12, { home: 2.58, draw: 2.98, away: 2.64 });
  assert.equal(malayToDecimal(-0.93)! > 2.07, true); assert.equal(malayToDecimal(0), null);
  // nha cho chap 0.5 (hien thi 0.5) -> line -0.5 (am = nha chap)
  assert.equal(parseBongdaMatchPage(PAGE.replace("<td>0</td><td>-0.93</td>", "<td>0.5</td><td>-0.93</td>"))!.ah[0].line, -0.5);
  // bien loi nhuan vo ly -> bo thi truong chap (khong bia)
  assert.equal(parseBongdaMatchPage(PAGE.replace("<td>0.95</td><td>0</td><td>0.95</td><td><script>document.write(oTool.changePL(_oddsType,0.83, true))</script></td><td>0</td><td>-0.93</td>", "<td>0.1</td><td>0</td><td>0.1</td><td>0.2</td><td>0</td><td>0.2</td>"))!.ah.length, 0);
  assert.equal(parseBongdaMatchPage("<html>khong co</html>"), null);
});
