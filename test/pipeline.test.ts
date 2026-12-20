import { test } from "node:test";
import assert from "node:assert/strict";
import { ClubMatcher, normalizeName } from "../src/clubMatch.ts";
import { ApiFootball, normalizeApiFootball } from "./legacySource.ts";
import { FootballData, normalizeFootballData } from "../src/providers/footballData.ts";
import { ProviderError } from "../src/providers/types.ts";
import { buildProviders, fetchFixtures } from "../src/pipeline/providers.ts";
import { gamesByTeam, leagueStats, predictMatch } from "../src/pipeline/strength.ts";
import { runBaseline, MISSING, OK_STATUS } from "../src/pipeline/baseline.ts";
import { runResults } from "../src/pipeline/results.ts";
import { dueJobs, dueStages } from "../src/scheduler.ts";
import { toFixtureRow } from "../src/repo.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";

const NOW = new Date("2026-12-05T23:00:00Z"); // 06:00 GMT+7 ngay 6/12

test("chuan hoa ten: bo hau to, dau, 'FC', 'de', ky tu dac biet", () => {
  assert.deepEqual(normalizeName("1. FC Köln"), ["koln"]);
  assert.deepEqual(normalizeName("Club Atlético de Madrid"), ["atletico", "madrid"]);
  assert.deepEqual(normalizeName("Bodø/Glimt"), ["bodo", "glimt"]);
  assert.deepEqual(normalizeName("Brighton & Hove Albion FC"), ["brighton", "hove", "albion"]);
});

test("ghep CLB: ten kieu nha cung cap ve dung club_id; mo ho thi tra null", () => {
  // Ten khac ten chuan (Olympique de Marseille...) di qua bang team_aliases; ten thua token khong con duoc doan (xem aliases.test.ts).
  const m = new ClubMatcher(CLUBS, { "Olympique de Marseille": "marseille" });
  const cases: [string, string, string | null][] = [
    ["Manchester United FC", "EPL", "manchester-united"], ["Man United", "EPL", "manchester-united"],
    ["Brighton & Hove Albion FC", "EPL", "brighton-hove-albion"], ["Tottenham Hotspur FC", "EPL", "tottenham-hotspur"],
    ["Club Atlético de Madrid", "LALIGA", "atletico-madrid"], ["Real Madrid CF", "LALIGA", "real-madrid"],
    ["1. FC Köln", "BUNDESLIGA", "fc-cologne"], ["Borussia Mönchengladbach", "BUNDESLIGA", "borussia-m-gladbach"],
    ["FC Bayern München", "BUNDESLIGA", "bayern-munich"], ["FC Internazionale Milano", "SERIE_A", "inter"],
    ["Olympique Lyonnais", "LIGUE_1", "lyon"], ["Olympique de Marseille", "LIGUE_1", "marseille"], ["Stade Rennais FC", "LIGUE_1", "rennes"],
    ["Fenerbahçe SK", "C1", "fenerbahce"], ["PSV", "C1", "psv-eindhoven"], ["Club Brugge KV", "C1", "club-brugge"],
    ["Sporting Clube de Portugal", "C1", "sporting-cp"], ["RC Deportivo de La Coruña", "LALIGA", "deportivo-a-coruna"],
    ["Deportivo Alavés", "LALIGA", "deportivo-alaves"],
    ["Real", "LALIGA", null],           // mo ho
    ["Doi Khong Ton Tai FC", "EPL", null],
  ];
  for (const [name, league, want] of cases) assert.equal(m.match(name, league), want, name);
});

test("chuan hoa API-Football va football-data.org ve cung dinh dang", () => {
  const af = normalizeApiFootball({ fixture: { id: 77, date: "2026-12-06T15:00:00+00:00", status: { short: "NS" } }, league: { id: 39, season: 2026 },
    teams: { home: { name: "Arsenal" }, away: { name: "Chelsea" } }, goals: { home: null, away: null } }, "EPL");
  assert.deepEqual([af.provider, af.providerFixtureId, af.status, af.season, af.kickoffUtc], ["apifootball", "77", "NS", "2026", "2026-12-06T15:00:00.000Z"]);
  const fd = normalizeFootballData({ id: 5, utcDate: "2026-12-06T15:00:00Z", status: "FINISHED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Chelsea FC" },
    score: { fullTime: { home: 2, away: 1 } } }, "EPL", "2026");
  assert.deepEqual([fd.status, fd.goalsHome, fd.goalsAway], ["FT", 2, 1]);
  assert.equal(normalizeApiFootball({ ...{ fixture: { id: 1, date: "2026-12-06T15:00:00+00:00", status: { short: "AET" } }, league: { id: 2, season: 2026 }, teams: { home: { name: "a" }, away: { name: "b" } }, goals: { home: 1, away: 1 } } }, "C1").status, "FT");
});

test("API-Football: loi plan duoc nhan ra, hao han muc doc tu header, het han muc thi dung", async () => {
  const planErr: typeof fetch = async () => new Response(JSON.stringify({ errors: { plan: "Free plans do not have access to this season, try from 2021 to 2023." }, response: [] }), { status: 200 });
  const af = new ApiFootball("k", planErr);
  await assert.rejects(() => af.fixturesForSeason("EPL", "2026"), (e: unknown) => e instanceof ProviderError && e.kind === "plan");
  assert.deepEqual(await af.probeSeason("2026"), { ok: false, reason: "plan: [apifootball] plan: Free plans do not have access to this season, try from 2021 to 2023." });
  const okRes: typeof fetch = async () => new Response(JSON.stringify({ errors: [], response: [{ fixture: { id: 1, date: "2026-12-06T15:00:00+00:00", status: { short: "NS" } }, league: { id: 39, season: 2026 }, teams: { home: { name: "A" }, away: { name: "B" } }, goals: { home: null, away: null } }] }),
    { status: 200, headers: { "x-ratelimit-requests-remaining": "0", "x-ratelimit-requests-limit": "100" } });
  const af2 = new ApiFootball("k", okRes);
  assert.equal((await af2.fixturesForSeason("EPL", "2026")).length, 1);
  assert.equal(af2.quota().remaining, 0);
  await assert.rejects(() => af2.fixturesForSeason("EPL", "2026"), (e: unknown) => e instanceof ProviderError && e.kind === "rate");
});

test("football-data.org: ma giai, 403 ngoai goi, 429, thieu matches", async () => {
  const fd403: typeof fetch = async () => new Response("{}", { status: 403 });
  await assert.rejects(() => new FootballData("t", fd403).fixturesForSeason("EPL", "2026"), (e: unknown) => e instanceof ProviderError && e.kind === "plan");
  await assert.rejects(() => new FootballData("t").fixturesForSeason("C2", "2026"), (e: unknown) => e instanceof ProviderError && e.kind === "plan"); // C2 khong thuoc goi Free
  const fd429: typeof fetch = async () => new Response("{}", { status: 429 });
  await assert.rejects(() => new FootballData("t", fd429).fixturesForSeason("EPL", "2026"), (e: unknown) => e instanceof ProviderError && e.kind === "rate");
  const bad: typeof fetch = async () => new Response("{}", { status: 200 });
  await assert.rejects(() => new FootballData("t", bad).fixturesForSeason("EPL", "2026"), (e: unknown) => e instanceof ProviderError && e.kind === "shape");
  assert.equal(new FootballData("t").covers("C3"), false);
});

test("chuyen nguon: football-data bi 429 thi API-Football gan nhat tra du lieu; ca hai loi thi ghi that bai, khong bao gio bia", async () => {
  const fdFail: typeof fetch = async () => new Response("{}", { status: 429 });
  const afOk: typeof fetch = async () => new Response(JSON.stringify({ errors: [], response: [{ fixture: { id: 9, date: "2026-12-06T15:00:00+00:00", status: { short: "NS" } }, league: { id: 39, season: 2026 }, teams: { home: { name: "Arsenal" }, away: { name: "Chelsea" } }, goals: { home: null, away: null } }] }), { status: 200 });
  const both = [new FootballData("t", fdFail), new ApiFootball("k", afOk)];
  const r = await fetchFixtures(both, "EPL", "2026");
  assert.equal(r.provider, "apifootball");
  assert.equal(r.failures.length, 1);
  const afPlan: typeof fetch = async () => new Response(JSON.stringify({ errors: { plan: "x" }, response: [] }), { status: 200 });
  const none = await fetchFixtures([new FootballData("t", fdFail), new ApiFootball("k", afPlan)], "EPL", "2026");
  assert.equal(none.provider, "none");
  assert.equal(none.fixtures.length, 0);
  assert.equal(none.failures.length, 2);
  assert.equal(buildProviders({}).length, 0);
  assert.equal(buildProviders({ FOOTBALL_DATA_TOKEN: "a" })[0].name, "footballdata");
});

function leagueRows() {
  const repoRows = epLeagueRaw().map((m) => normalizeFootballData(m, "EPL", "2026"));
  const matcher = new ClubMatcher(CLUBS);
  return repoRows.map((f) => toFixtureRow(f, matcher.match(f.homeName, "EPL"), matcher.match(f.awayName, "EPL")));
}

test("suc manh theo ban thang: manh hon thi xac suat cao hon, tong 100.0, thieu tran thi null (khong bia)", () => {
  const rows = leagueRows();
  assert.ok(rows.every((r) => r.home_club_id && r.away_club_id), "ghep het ten");
  const ls = leagueStats(rows)!;
  assert.ok(ls.avgGoals > 0.5 && ls.homeAvg > 0);
  const strong = predictMatch("arsenal", "everton", rows)!;
  const weak = predictMatch("everton", "arsenal", rows)!;
  assert.ok(strong.homePct > weak.homePct, `${strong.homePct} vs ${weak.homePct}`);
  assert.ok(strong.homePct > strong.awayPct);
  for (const p of [strong, weak]) assert.ok(Math.abs(p.homePct + p.drawPct + p.awayPct - 100) < 1e-9);
  assert.equal(predictMatch("arsenal", "khong-co-doi-nay", rows), null);
  assert.equal(predictMatch("arsenal", "everton", rows.slice(0, 4)), null);
  assert.ok(gamesByTeam(rows).get("arsenal")!.length === 10);
});

function fdFetch(map: Record<string, unknown[]>): typeof fetch {
  return async (input) => {
    const url = String(input);
    const code = /competitions\/(\w+)\/matches/.exec(url)?.[1] ?? "";
    return new Response(JSON.stringify({ matches: map[code] ?? [] }), { status: 200 });
  };
}

test("GD1 tron ven: dong bo lich, ghep ten, xac suat cho giai VDQG, de trong cho C1, ten la vao hang cho", async () => {
  const repo = new MemoryRepo(CLUBS);
  const upcoming = [
    { id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } },
    { id: 9002, utcDate: "2026-12-06T15:00:00Z", status: "TIMED", homeTeam: { name: "Chelsea FC" }, awayTeam: { name: "Ten Khong Biet FC" }, score: { fullTime: { home: null, away: null } } },
    { id: 9003, utcDate: "2026-12-09T15:00:00Z", status: "TIMED", homeTeam: { name: "Fulham FC" }, awayTeam: { name: "Brentford FC" }, score: { fullTime: { home: null, away: null } } }, // ngoai cua so 24h
  ];
  const cl = [{ id: 9101, utcDate: "2026-12-06T20:00:00Z", status: "TIMED", homeTeam: { name: "Real Madrid CF" }, awayTeam: { name: "Manchester City FC" }, score: { fullTime: { home: null, away: null } } }];
  const providers = [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), ...upcoming], CL: cl }))];
  const rep = await runBaseline({ repo, providers, now: NOW, leagues: ["EPL", "C1"], season: "2026" });
  assert.equal(rep.baselines, 2); // Arsenal-Everton va Real Madrid-Man City
  assert.equal(rep.withProbabilities, 1);
  const arsenal = repo.baselines.get("20261206_EPL_arsenal_everton")!;
  assert.ok(arsenal, "match_id theo ngay bong da UTC va club_id");
  assert.equal(arsenal.data_status, OK_STATUS);
  assert.equal(arsenal.xg_source, "goals_based");
  assert.equal(Number(arsenal.poisson_home_win_prob) + Number(arsenal.poisson_draw_prob) + Number(arsenal.poisson_away_win_prob), 100);
  assert.equal(arsenal.kickoff_time_gmt7, "2026-12-06T12:30:00.000Z"); // thoi diem tuyet doi (UTC)
  const c1 = repo.baselines.get("20261206_C1_real-madrid_manchester-city")!; // 20:00 UTC van la ngay bong da 6/12 (GMT+7 truoc day lam lech sang 7/12)
  assert.ok(c1);
  assert.equal(c1.data_status, MISSING);
  assert.equal(c1.poisson_home_win_prob, undefined);
  assert.ok(repo.pending.some((p) => p.alias === "Ten Khong Biet FC"));
  assert.ok(rep.skipped.some((s) => s.reason.includes("team_aliases_pending")));
  assert.equal(repo.usage.footballdata, 2);
  assert.equal(repo.scans.filter((s) => s.stage === "G1").length, 2);
});

test("GD1 chay lai khong tao ban ghi trung (ghi de theo match_id)", async () => {
  const repo = new MemoryRepo(CLUBS);
  const up = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
  const providers = () => [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), ...up] }))];
  await runBaseline({ repo, providers: providers(), now: NOW, leagues: ["EPL"], season: "2026" });
  await runBaseline({ repo, providers: providers(), now: NOW, leagues: ["EPL"], season: "2026" });
  assert.equal(repo.baselines.size, 1);
});

test("GD4a: ghi ti so that va ket qua du doan 1X2; tran chua ket thuc thi doi", async () => {
  const repo = new MemoryRepo(CLUBS);
  const mk = (id: number, status: string, gh: number | null, ga: number | null) => ({ id, utcDate: "2026-12-06T12:30:00Z", status, homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: gh, away: ga } } });
  // GD1 truoc
  await runBaseline({ repo, providers: [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), mk(9001, "TIMED", null, null)] }))], now: NOW, leagues: ["EPL"], season: "2026" });
  const base = repo.baselines.get("20261206_EPL_arsenal_everton")!;
  // 19:30 GMT+7 = 12:30 UTC, ket thuc ~14:20 UTC; gio kiem tra 14:30 UTC
  const later = new Date("2026-12-06T14:30:00Z");
  const early = await runResults({ repo, providers: [new FootballData("t", fdFetch({ PL: [mk(9001, "IN_PLAY", 1, 0)] }))], now: new Date("2026-12-06T13:00:00Z"), season: "2026" });
  assert.equal(early.pending, 0); // chua den gio hoi nguon: khong ton luot goi
  const live = await runResults({ repo, providers: [new FootballData("t", fdFetch({ PL: [mk(9001, "IN_PLAY", 1, 0)] }))], now: later, season: "2026" });
  assert.equal(live.pending, 1); assert.equal(live.audited, 0); assert.equal(live.notFinalYet, 1);
  const done = await runResults({ repo, providers: [new FootballData("t", fdFetch({ PL: [mk(9001, "FINISHED", 3, 1)] }))], now: later, season: "2026" });
  assert.equal(done.audited, 1);
  const audit = repo.audits.get("20261206_EPL_arsenal_everton")!;
  assert.equal(audit.ft_score_actual, "3-1");
  assert.equal(audit.audit_verified, true);
  const out = repo.outcomes[0];
  assert.equal(out.market, "1X2");
  assert.equal(out.selection, "HOME");
  assert.equal(out.result, "WIN");
  assert.ok(Number(base.poisson_home_win_prob) > 0);
  const again = await runResults({ repo, providers: [new FootballData("t", fdFetch({ PL: [mk(9001, "FINISHED", 3, 1)] }))], now: later, season: "2026" });
  assert.equal(again.pending, 0); // da audit thi khong hoi lai
});

test("lich: 23:00 UTC la giai thu 0, 23:05 la giai thu 5, 23:06 khong chay GD1; GD4a moi 15 phut", () => {
  const at = (hhmm: string) => new Date(`2026-12-05T${hhmm}:00Z`);
  assert.deepEqual(dueJobs("* * * * *", at("23:00")), [{ kind: "baseline", leagueIndex: 0 }]);
  assert.deepEqual(dueJobs("* * * * *", at("23:07")), [{ kind: "baseline", leagueIndex: 7 }]);   // 8 giai: chi so 0..7
  assert.deepEqual(dueJobs("* * * * *", at("23:08")), []);
  assert.deepEqual(dueJobs("* * * * *", at("23:15")), [{ kind: "results" }]);
  assert.deepEqual(dueJobs("* * * * *", at("10:30")), [{ kind: "results" }]);
  assert.deepEqual(dueJobs("* * * * *", at("10:07")), [{ kind: "dispatch" }]);
  assert.deepEqual(dueJobs("* * * * *", at("10:08")), []);
  assert.deepEqual(dueJobs("0 23 * * *", at("23:00")), []);
  const ko = new Date("2026-12-06T15:00:00Z");
  assert.deepEqual(dueStages(ko, new Date("2026-12-06T12:00:30Z")), ["G2A"]);
  assert.deepEqual(dueStages(ko, new Date("2026-12-06T13:00:00Z")), ["G2B"]);
  assert.deepEqual(dueStages(ko, new Date("2026-12-06T14:00:00Z")), ["G3A"]);
  assert.deepEqual(dueStages(ko, new Date("2026-12-06T14:30:00Z")), ["G3B"]);
  assert.deepEqual(dueStages(ko, new Date("2026-12-06T14:10:00Z")), []);
});


test("enoughXg: khong truyen minGames van dung MIN_GAMES (loi d.minGames undefined lam xG that khong bao gio duoc dung)", async () => {
  const { enoughXg } = await import("../src/pipeline/baseline.ts");
  const six = Array(6).fill(0), five = Array(5).fill(0);
  assert.equal(enoughXg({ home: six, away: six }), true);
  assert.equal(enoughXg({ home: six, away: five }), false);
  assert.equal(enoughXg({ home: five, away: five }, 5), true);
});
