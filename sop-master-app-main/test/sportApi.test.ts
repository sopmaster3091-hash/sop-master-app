import test from "node:test";
import assert from "node:assert/strict";
import { SportApi, isLeague, normalizeH2H } from "../src/providers/sportApi.ts";
import { ProviderError } from "../src/providers/types.ts";

// Du lieu mau lay tu tai lieu https://sportapi.ai/docs
const arsenalLeeds = { id: 13596176, home_id: 311, away_id: 352, date: "2026-10-10", datetime: "2026-10-10 13:30:00", kickoff_utc: "2026-10-10T11:30:00Z", home_score: 2, away_score: 1,
  status: "FT", league_id: 24, league_name: "Premier League", league_geo: "GB-ENG", home_team: "Arsenal", away_team: "Leeds United", home_coach: "Mikel Arteta", away_coach: "Daniel Farke",
  events: [
    { event_type: "goal", team_side: "away", player_name: "J. Justin", minute: "55'", extra_info: "Goal" },
    { event_type: "yellow_card", team_side: "away", player_name: "A. Tanaka", minute: "36'", extra_info: null },
    { event_type: "red_card", team_side: "away", player_name: "J. Bogle", minute: "90+3'", extra_info: null },
    { event_type: "substitution", team_side: "home", player_name: "P. Hincapié", minute: "82'", extra_info: null },
  ] };
const brazilSerieA = { ...arsenalLeeds, id: 1, league_name: "Serie A", league_geo: "BR", home_team: "Flamengo", away_team: "Santos" };
const clFixture = { ...arsenalLeeds, id: 2, league_name: "UEFA Champions League", league_geo: "", home_team: "Slavia Prague", away_team: "Arsenal", status: "Scheduled", home_score: null, away_score: null, events: [] };
const lineups = { success: true, fixture_id: 13596176, available: true, data: {
  home: { starters: [{ name: "David Raya", position: "Goalkeeper", shirt: 1, mins_played: 90 }, { name: "B. White", position: "Defender", shirt: 4, mins_played: 63 }], subs: [{ name: "P. Hincapié", position: "Substitute", shirt: 5, mins_played: 8 }] },
  away: { starters: [{ name: "J. Bogle", position: "Midfielder", shirt: 2, mins_played: 86 }, { name: "A. Tanaka", position: "Midfielder", shirt: 6, mins_played: 90 }], subs: [{ name: "S. Longstaff", position: "Substitute", shirt: 8, mins_played: 0 }] } } };
const h2h = { success: true, data: [
  { id: 577, date: "2025-08-31", home_score: 1, away_score: 0, status: "FT", home_team: "Liverpool", away_team: "Arsenal", league_name: "Premier League" },
  { id: 604, date: "2026-01-08", home_score: 0, away_score: 0, status: "FT", home_team: "Arsenal", away_team: "Liverpool", league_name: "Premier League" },
  { id: 700, date: "2026-12-30", home_score: null, away_score: null, status: "Scheduled", home_team: "Arsenal", away_team: "Liverpool", league_name: "Premier League" } ] };

function fakeFetch(routes: Record<string, unknown>, headers: Record<string, string> = { "x-ratelimit-remaining": "990", "x-ratelimit-month-remaining": "6500", "x-ratelimit-limit": "1000" }) {
  const calls: string[] = [];
  const f = (async (url: string, init: { headers: Record<string, string> }) => {
    const path = String(url).replace("https://sportapi.ai/api", ""); calls.push(path);
    assert.equal(init.headers["X-Api-Key"], "sk_test");
    const hit = routes[path];
    return hit === undefined ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(hit), { status: 200, headers });
  }) as unknown as typeof fetch;
  return { f, calls };
}

test("nhan dien giai: dung quoc gia, loai Serie A cua Brazil", () => {
  assert.ok(isLeague("EPL", arsenalLeeds)); assert.ok(isLeague("C1", clFixture));
  assert.ok(!isLeague("SERIE_A", brazilSerieA)); assert.ok(!isLeague("EPL", clFixture));
  assert.ok(isLeague("BUNDESLIGA", { league_name: "Bundesliga", league_geo: "DE" })); assert.ok(!isLeague("BUNDESLIGA", { league_name: "Bundesliga", league_geo: "AT" }));
  assert.ok(!isLeague("BUNDESLIGA", { league_name: "2. Bundesliga", league_geo: "DE" }));
});

test("lich theo ngay: 1 luot cho ca ngay, loc dung giai va ngay UTC, nho ma doi khong ton them luot", async () => {
  const { f, calls } = fakeFetch({ "/fixtures/date/2026-10-10": { success: true, data: [arsenalLeeds, brazilSerieA, { ...arsenalLeeds, id: 9, kickoff_utc: "2026-10-11T00:30:00Z" }] } });
  const api = new SportApi("sk_test", f);
  const epl = await api.fixturesOnDate("EPL", "2026", "2026-10-10");
  assert.equal(epl.length, 1);
  assert.deepEqual([epl[0].providerFixtureId, epl[0].provider, epl[0].status, epl[0].homeName, epl[0].goalsHome], ["13596176", "sportapi", "FT", "Arsenal", 2]);
  assert.equal((await api.fixturesOnDate("SERIE_A", "2026", "2026-10-10")).length, 0);   // Serie A Brazil bi loai
  const ids = await api.teamIdsFor(["13596176"]);
  assert.deepEqual(ids.get("13596176"), { home: 311, away: 352 });
  assert.equal(calls.length, 1);
  assert.deepEqual([api.quota().remaining, api.quota().limit, api.quota().used], [990 < 6500 ? 990 : 6500, 1000, 1]);
});

test("han muc: lay so nho nhat giua han muc ngay va han muc thang", async () => {
  const { f } = fakeFetch({ "/fixtures/date/2026-10-10": { success: true, data: [] } }, { "x-ratelimit-remaining": "900", "x-ratelimit-month-remaining": "120", "x-ratelimit-limit": "1000" });
  const api = new SportApi("sk_test", f); await api.fixturesOnDate("EPL", "2026", "2026-10-10");
  assert.equal(api.quota().remaining, 120);
});

test("H2H: chi tran da ket thuc, moi nhat truoc, doc dung ma doi", async () => {
  const { f, calls } = fakeFetch({ "/fixtures/h2h/311/312": h2h });
  const items = await new SportApi("sk_test", f).headToHead(311, 312, 5);
  assert.deepEqual(items.map((x) => [x.date, x.score, x.home]), [["2026-01-08", "0-0", "Arsenal"], ["2025-08-31", "1-0", "Liverpool"]]);
  assert.deepEqual(calls, ["/fixtures/h2h/311/312"]);
  assert.equal(normalizeH2H(h2h.data as never, 1).length, 1);
});

test("chi tiet sau tran: ty so, su kien, doi hinh, phut thi dau, the phat (2 luot goi)", async () => {
  const { f, calls } = fakeFetch({ "/fixtures/13596176": { success: true, fixture: arsenalLeeds }, "/fixtures/13596176/lineups": lineups });
  const [d] = await new SportApi("sk_test", f).fixtureDetails(["13596176"]);
  assert.deepEqual([d.status, d.goalsHome, d.goalsAway, d.homeName, d.awayName], ["FT", 2, 1, "Arsenal", "Leeds United"]);
  assert.deepEqual(calls, ["/fixtures/13596176", "/fixtures/13596176/lineups"]);
  assert.deepEqual(d.events!.map((e) => [e.minute, e.type, e.teamName]), [[55, "goal", "Leeds United"], [36, "card", "Leeds United"], [90, "card", "Leeds United"], [82, "subst", "Arsenal"]]);
  assert.ok(d.events!.some((e) => e.type === "card" && /red/i.test(e.detail)));
  assert.equal(d.lineups!.home.coach, "Mikel Arteta");
  const bogle = d.players!.find((p) => p.name === "J. Bogle")!;
  assert.deepEqual([bogle.minutes, bogle.started, bogle.red, bogle.teamName], [86, true, 1, "Leeds United"]);
  assert.equal(d.players!.find((p) => p.name === "A. Tanaka")!.yellow, 1);
  assert.deepEqual([d.players!.find((p) => p.name === "P. Hincapié")!.minutes, d.players!.find((p) => p.name === "P. Hincapié")!.started], [8, false]);
  assert.equal(d.xg, null);   // SportAPI khong co xG
});

test("tran chua da: khong goi doi hinh, khong bia doi hinh/phut thi dau", async () => {
  const { f, calls } = fakeFetch({ "/fixtures/2": { success: true, fixture: clFixture } });
  const [d] = await new SportApi("sk_test", f).fixtureDetails(["2"]);
  assert.deepEqual([d.status, d.lineups, d.players, calls.length], ["NS", null, null, 1]);
});

test("loi: 401 la sai khoa, 429 la het han muc; khong co ke nha cai", async () => {
  const mk = (status: number) => new SportApi("sk_test", (async () => new Response("{}", { status })) as unknown as typeof fetch);
  await assert.rejects(() => mk(401).fixturesOnDate("EPL", "2026", "2026-10-10"), (e: ProviderError) => e.kind === "auth");
  await assert.rejects(() => mk(429).fixturesOnDate("EPL", "2026", "2026-10-10"), (e: ProviderError) => e.kind === "rate");
  const api = mk(200); assert.deepEqual([await api.oddsForFixture(), (await api.oddsForLeagueDate()).size], [[], 0]);
});
