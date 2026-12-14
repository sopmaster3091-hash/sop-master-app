import test from "node:test";
import assert from "node:assert/strict";
import { LiveScore, esdToUtcIso, formationOf, leagueOfStage, normalizeDay, normalizeLineups, statusOf } from "../src/providers/liveScore.ts";
import { americanToDecimal, bookFromEspn, parseScoreboard, EspnOdds } from "../src/providers/espnOdds.ts";
import { FreeSources, matchEvents } from "../src/providers/freeSources.ts";
import { AuditSources } from "../src/providers/auditSources.ts";
import { SportApi } from "../src/providers/sportApi.ts";
import { canonPlayerId } from "../src/providers/playerKey.ts";
import { sameClub } from "../src/providers/nameMatch.ts";
import { fillH2H } from "../src/pipeline/h2h.ts";
import { MemoryRepo } from "./helpers.ts";
import { auditSource, dailyLimitOf, h2hSource, isFree, liveSource } from "../src/pipeline/sources.ts";
import { ProviderError } from "../src/providers/types.ts";

// ---- Du lieu mau theo khoa THAT thay trong log probe (Stages/Events/Eid/Esd/Eps/T1/T2, Lu/Ps/Fp/Fo/Snu). Dang tong hop, khong phai phan hoi nguyen ban. ----
const ev = (eid: string, esd: string, eps: string, h: string, a: string, extra = {}) => ({ Eid: eid, Esd: esd, Eps: eps, T1: [{ Nm: h }], T2: [{ Nm: a }], ...extra });
const DAY_13 = { Stages: [
  { Snm: "Premier League", Cnm: "England", Events: [ev("1793657", "20261213003000", "FT", "Manchester City", "Chelsea", { Tr1: "3", Tr2: "1" }), ev("1793700", "20261213213000", "NS", "Arsenal", "Everton")] },
  { Snm: "Premier League", Cnm: "Russia", Events: [ev("9", "20261213213000", "NS", "Zenit", "Spartak")] },
  { Snm: "Bundesliga", Cnm: "Germany", Events: [ev("1801", "20261213213000", "NS", "1. FSV Mainz 05", "SC Freiburg")] },
  { Snm: "Bundesliga", Cnm: "Austria", Events: [ev("5", "20261213213000", "NS", "Sturm", "Rapid")] },
  { Snm: "UEFA Champions League", Cnm: "Europe", Events: [ev("77", "20261213213000", "NS", "Slavia Praha", "Arsenal")] },
] };
const DAY_14 = { Stages: [{ Snm: "Serie A", Cnm: "Italy", Events: [ev("1900", "20261214010000", "NS", "Inter", "Milan")] }] };

const GRIDS = ["1:1", "2:1", "2:2", "2:3", "2:4", "3:1", "3:2", "3:3", "3:4", "4:1", "4:2"];
const POSN = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4];
const player = (i: number, name: string, fp: string | null, pos = POSN[i] ?? 3) => ({ Pid: String(100 + i), Fn: name.split(" ")[0], Ln: name.split(" ").slice(1).join(" "), Pos: pos, Pon: "x", Snu: i + 1, ...(fp ? { Fp: fp } : {}) });
const team = (tnb: number, tag: string, fo = "4-4-2", starters = 11) => ({ Tnb: tnb, Fo: fo, IS: 0,
  Ps: [...GRIDS.slice(0, starters).map((g, i) => player(i, `${tag}${i} Surname${tag}${i}`, g)), ...[11, 12, 13].map((i) => player(i, `${tag}${i} Sub${tag}${i}`, null))] });
const LINEUPS = { Eid: "1793700", Lu: [team(1, "H"), team(2, "A", "4-3-3")], Subs: [] };

function routes(map: Record<string, unknown>, calls: string[] = [], status = 200) {
  return (async (url: string) => {
    const path = String(url).replace("https://prod-cdn-public-api.livescore.com/v1/api/app", "").replace("https://site.api.espn.com/apis/site/v2/sports/soccer", "");
    calls.push(path);
    const key = Object.keys(map).find((k) => path.startsWith(k));
    return key ? new Response(JSON.stringify(map[key]), { status }) : new Response("<html>nf</html>", { status: 404 });
  }) as unknown as typeof fetch;
}
const noSleep = async () => {};

test("LiveScore: nhan dien giai theo ten + nuoc, loai giai trung ten o nuoc khac va giai nu/vong loai", () => {
  assert.equal(leagueOfStage("Premier League", "England"), "EPL");
  assert.equal(leagueOfStage("Premier League", "Russia"), null);
  assert.equal(leagueOfStage("Bundesliga", "Austria"), null);
  assert.equal(leagueOfStage("UEFA Champions League", "Europe"), "C1");
  assert.equal(leagueOfStage("UEFA Champions League Women", "Europe"), null);
  assert.equal(leagueOfStage("UEFA Europa Conference League", "Europe"), "C3");
  assert.equal(leagueOfStage("UEFA Europa League", "Europe"), "C2");
});

test("LiveScore: gio Esd cua danh sach ngay tinh theo mui gio 7 -> doi sang UTC (00:30 ngay 13 = 17:30 UTC ngay 12)", () => {
  assert.equal(esdToUtcIso("20261213003000"), "2026-12-12T17:30:00.000Z");
  assert.equal(esdToUtcIso("abc"), null);
  assert.deepEqual(["NS", "FT", "AET", "HT", "67'", "Postp.", "Canc."].map(statusOf), ["NS", "FT", "FT", "LIVE", "LIVE", "PST", "CANC"]);
});

test("LiveScore: chuan hoa lich ngay (chi giai muc tieu, ty so chi khi da/dang da)", () => {
  const list = normalizeDay(DAY_13, "2026");
  assert.deepEqual(list.map((f) => [f.providerFixtureId, f.leagueCode, f.status]), [["1793657", "EPL", "FT"], ["1793700", "EPL", "NS"], ["1801", "BUNDESLIGA", "NS"], ["77", "C1", "NS"]]);
  assert.deepEqual([list[0].goalsHome, list[0].goalsAway, list[1].goalsHome], [3, 1, null]);
  assert.equal(list[0].kickoffUtc, "2026-12-12T17:30:00.000Z");
});

test("LiveScore: ngay UTC trai hai trang lich (ngay X va X+1 theo gio +7), loc dung ngay UTC, 1 luot moi trang", async () => {
  const calls: string[] = [];
  const ls = new LiveScore(routes({ "/date/soccer/20261212/7": { Stages: [] }, "/date/soccer/20261213/7": DAY_13 }, calls), undefined, noSleep);
  const r = await ls.fixturesOnDate("EPL", "2026", "2026-12-12");
  assert.deepEqual(r.map((f) => f.providerFixtureId), ["1793657"]);
  assert.equal(calls.length, 2);
  await ls.fixturesOnDate("BUNDESLIGA", "2026", "2026-12-12");
  assert.equal(calls.length, 2);   // nho theo ngay, khong goi lai
});

test("LiveScore: 403 la bi chan (khong thu lai), 404 la khong co, 500 thu lai roi bao loi", async () => {
  const mk = (st: number) => new LiveScore((async () => new Response("{}", { status: st })) as unknown as typeof fetch, undefined, noSleep);
  await assert.rejects(() => mk(403).fixturesOnDate("EPL", "2026", "2026-12-12"), (e: ProviderError) => e.kind === "auth");
  await assert.rejects(() => mk(404).fixturesOnDate("EPL", "2026", "2026-12-12"), (e: ProviderError) => e.kind === "shape");
  const ls = mk(500);
  await assert.rejects(() => ls.fixturesOnDate("EPL", "2026", "2026-12-12"), (e: ProviderError) => e.kind === "http");
  assert.equal(ls.quota().used, 3);
});

test("Doi hinh: du 11 nguoi da chinh moi doi, doc so ao, so do, ma cau thu trung tinh; thieu thi null", () => {
  const h = "Arsenal", a = "Everton";
  const lu = normalizeLineups(LINEUPS, h, a)!;
  assert.equal(lu.home.starters.length, 11); assert.equal(lu.away.subs.length, 3);
  assert.deepEqual([lu.home.formation, lu.away.formation], ["4-4-2", "4-3-3"]);
  assert.deepEqual([lu.home.starters[0].pos, lu.home.starters[1].pos, lu.home.starters[10].pos], ["G", "D", "F"]);
  assert.deepEqual([lu.home.starters[0].grid, lu.home.starters[0].number, lu.home.subs[0].grid], ["1:1", 1, null]);
  assert.equal(lu.home.starters[0].id, "surnameh0:1");
  assert.equal(normalizeLineups({ ...LINEUPS, Lu: [team(1, "H", "4-4-2", 10), team(2, "A")] }, h, a), null);       // thieu 1 cau thu
  assert.equal(normalizeLineups({ Lu: [team(1, "H")] }, h, a), null);                                              // thieu 1 doi
  assert.equal(normalizeLineups({ Lu: [] }, h, a), null);
  assert.equal(normalizeLineups(null, h, a), null);
  const twoKeepers = { Lu: [{ ...team(1, "H"), Ps: team(1, "H").Ps.map((p, i) => (i === 1 ? { ...p, Pos: 1 } : p)) }, team(2, "A")] };
  assert.equal(normalizeLineups(twoKeepers, h, a), null);                                                           // 2 thu mon: sai logic
  assert.deepEqual(["4-3-3", "433", "4231", "x", null].map(formationOf), ["4-3-3", "4-3-3", "4-2-3-1", null, null]);
});

test("Ma cau thu trung tinh: cung ho + so ao du ten viet khac, khong dinh nha/khach", () => {
  assert.equal(canonPlayerId("Pedro Neto", 7), canonPlayerId("P. Neto", 7));
  assert.equal(canonPlayerId("Pablo Hincapié", 5), canonPlayerId("P. Hincapie", 5));
  assert.equal(canonPlayerId("Vinicius Junior", 7), "vinicius:7");
  assert.notEqual(canonPlayerId("P. Neto", 7), canonPlayerId("P. Neto", 8));
});

test("LiveScore.fixtureDetails: chi lineupsOnly; tran khong co doi hinh -> lineups null; khong goi them cong sau tran", async () => {
  const calls: string[] = [];
  const ls = new LiveScore(routes({ "/date/soccer/20261213/7": DAY_13, "/date/soccer/20261214/7": DAY_14, "/date/soccer/20261212/7": { Stages: [] }, "/lineups/soccer/1793700": LINEUPS }, calls), undefined, noSleep);
  await ls.fixturesOnDate("EPL", "2026", "2026-12-13");
  const [d] = await ls.fixtureDetails(["1793700"], { lineupsOnly: true });
  assert.deepEqual([d.homeName, d.awayName, d.status, d.lineups?.home.starters.length, d.events, d.xg], ["Arsenal", "Everton", "NS", 11, null, null]);
  assert.ok(!calls.some((c) => c.includes("incidents") || c.includes("statistics")));
  await assert.rejects(() => ls.fixtureDetails(["1793700"]), (e: ProviderError) => e.kind === "shape");
  const none = new LiveScore(routes({ "/date/soccer/20261213/7": DAY_13, "/date/soccer/20261214/7": DAY_14, "/date/soccer/20261212/7": { Stages: [] } }), undefined, noSleep);   // lineups 404
  await none.fixturesOnDate("EPL", "2026", "2026-12-13");
  assert.equal((await none.fixtureDetails(["1793700"], { lineupsOnly: true }))[0].lineups, null);
});

test("LiveScore.xgFor: Stat[].Tnb 1/2 -> xG nha/khach; thieu Xg -> null", async () => {
  const mk = (stat: unknown) => new LiveScore(routes({ "/date/soccer/20261213/7": DAY_13, "/date/soccer/20261212/7": { Stages: [] }, "/statistics/soccer/1793657": { Eid: "1793657", Stat: stat } }), undefined, noSleep);
  const fx = { provider: "sportapi" as const, providerFixtureId: "13596176", leagueCode: "EPL" as const, season: "2026", kickoffUtc: "2026-12-12T17:30:00Z", status: "FT" as const, homeName: "Man City", awayName: "Chelsea", goalsHome: 3, goalsAway: 1 };
  assert.deepEqual(await mk([{ Tnb: 1, Xg: 3.41 }, { Tnb: 2, Xg: 0.8 }]).xgFor(fx), { home: 3.41, away: 0.8 });
  assert.equal(await mk([{ Tnb: 1, Xg: 3.41 }, { Tnb: 2 }]).xgFor(fx), null);
  assert.equal(await mk([]).xgFor({ ...fx, homeName: "Wolves" }), null);   // khong ghep duoc tran
});

// ---- ESPN ----
test("ESPN: doi tien My sang thap phan", () => {
  assert.equal(americanToDecimal(135), 2.35);
  assert.ok(Math.abs(americanToDecimal(-175)! - 1.5714) < 1e-3);
  assert.equal(americanToDecimal("+110"), 2.1); assert.equal(americanToDecimal("EVEN"), 2);
  assert.deepEqual([americanToDecimal(0), americanToDecimal("abc"), americanToDecimal(50), americanToDecimal(null)], [null, null, null, null]);
});
const odds = (homeFav: boolean, spread: number) => ({ provider: { name: "DraftKings" }, overUnder: 2.5, spread, overOdds: -140, underOdds: 110,
  homeTeamOdds: { favorite: homeFav, moneyLine: homeFav ? 135 : 240, spreadOdds: homeFav ? 120 : -190 }, awayTeamOdds: { favorite: !homeFav, moneyLine: homeFav ? 175 : -110, spreadOdds: homeFav ? -175 : 105 }, drawOdds: { moneyLine: 250 } });
test("ESPN: kèo -> BookOdds; chap tinh theo cua tren (favorite), khong tin dau cua spread", () => {
  const h = bookFromEspn(odds(true, -0.5))!;
  assert.deepEqual(h.x12!, { home: 2.35, draw: 3.5, away: 2.75 });
  assert.equal(h.ah[0].line, -0.5);
  assert.deepEqual([h.ou[0].line, h.ou[0].over.toFixed(3), h.ou[0].under], [2.5, "1.714", 2.1]);
  assert.equal(bookFromEspn(odds(false, -0.5))!.ah[0].line, 0.5);   // khach la cua tren: nha chap +0.5
  assert.equal(bookFromEspn(odds(false, 0.5))!.ah[0].line, 0.5);    // dau spread khac quy uoc van ra cung ket qua
  assert.equal(bookFromEspn({ provider: { name: "X" } }), null);
  const noAhPrice = bookFromEspn({ ...odds(true, -0.5), homeTeamOdds: { favorite: true, moneyLine: 135 } })!;
  assert.deepEqual([noAhPrice.ah.length, !!noAhPrice.x12], [0, true]);                 // thieu gia chap -> bo chap, giu 1X2
  const noDraw = bookFromEspn({ ...odds(true, -0.5), drawOdds: undefined })!;
  assert.deepEqual([noDraw.x12, noDraw.ah.length, noDraw.ou.length], [undefined, 1, 1]);   // thieu gia hoa -> bo 1X2, khong doan
});

const ESPN_DAY = { events: [
  { id: "e1", date: "2026-12-13T14:30Z", competitions: [{ competitors: [{ homeAway: "home", team: { displayName: "Arsenal" } }, { homeAway: "away", team: { displayName: "Everton" } }], odds: [odds(true, -1.5)] }] },
  { id: "e2", date: "2026-12-13T14:30Z", competitions: [{ competitors: [{ homeAway: "home", team: { displayName: "Mainz" } }, { homeAway: "away", team: { displayName: "SC Freiburg" } }], odds: [odds(true, -0.5)] }] },
  { id: "e3", date: "2026-12-13T21:00Z", competitions: [{ competitors: [{ homeAway: "home", team: { displayName: "Brighton" } }, { homeAway: "away", team: { displayName: "Fulham" } }], odds: [] }] },
] };

test("Ghep ten doi: viet tat / ten day du / dau cau", () => {
  assert.ok(sameClub("Man City", "Manchester City")); assert.ok(sameClub("1. FSV Mainz 05", "Mainz")); assert.ok(sameClub("Slavia Praha", "Slavia Prague"));
  assert.ok(!sameClub("Leicester City", "Manchester City")); assert.ok(!sameClub("", "Arsenal"));
});

test("FreeSources: kèo lay theo giai-ngay (ESPN) va gan vao id tran cua LiveScore; tran khong ghep duoc / khong co keo thi bo", async () => {
  const ls = new LiveScore(routes({ "/date/soccer/20261213/7": DAY_13, "/date/soccer/20261214/7": DAY_14, "/date/soccer/20261212/7": { Stages: [] } }), undefined, noSleep);
  const espnCalls: string[] = [];
  const espn = new EspnOdds(routes({ "/eng.1/scoreboard": ESPN_DAY, "/ger.1/scoreboard": ESPN_DAY }, espnCalls), undefined, noSleep);
  const fs = new FreeSources(ls, espn);
  const epl = await fs.oddsForLeagueDate("EPL", "2026", "2026-12-13");
  assert.deepEqual([...epl.keys()], ["1793700"]);                       // Arsenal - Everton; Man City - Chelsea da da xong o ngay UTC 12
  assert.equal(epl.get("1793700")![0].name, "DraftKings");
  const bl = await fs.oddsForLeagueDate("BUNDESLIGA", "2026", "2026-12-13");
  assert.deepEqual([...bl.keys()], ["1801"]);                           // Mainz (ten ngan) khop 1. FSV Mainz 05
  assert.deepEqual((await fs.oddsForFixture("1793700"))[0].x12, { home: 2.35, draw: 3.5, away: 2.75 });
  assert.deepEqual(await fs.oddsForFixture("khong-co"), []);
  assert.ok(fs.quota().used > 0 && fs.quota().remaining === null);
  await assert.rejects(() => fs.fixturesForSeason(), (e: ProviderError) => e.kind === "shape");
  assert.equal(matchEvents([], parseScoreboard(ESPN_DAY)).size, 0);
});

test("FreeSources: hai ung vien trung nhau thi khong ghep (khong doan)", () => {
  const evs = parseScoreboard(ESPN_DAY).concat(parseScoreboard(ESPN_DAY).slice(0, 1).map((e) => ({ ...e, id: "dup" })));
  const fx = normalizeDay(DAY_13, "2026").filter((f) => f.providerFixtureId === "1793700");
  assert.equal(matchEvents(fx, evs).size, 0);
});

// ---- GD4b: SportAPI + xG LiveScore ----
const sportFx = { id: 13596176, home_id: 311, away_id: 352, kickoff_utc: "2026-12-12T17:30:00Z", home_score: 3, away_score: 1, status: "FT", league_name: "Premier League", league_geo: "GB-ENG", home_team: "Man City", away_team: "Chelsea", events: [] };
test("AuditSources: chi tiet tu SportAPI + xG tu LiveScore; LiveScore loi thi xG trong, khong lam hong GD4b", async () => {
  const sp = (async (url: string) => {
    const p = String(url).replace("https://sportapi.ai/api", "");
    if (p === "/fixtures/date/2026-12-12") return new Response(JSON.stringify({ success: true, data: [sportFx] }), { status: 200 });
    if (p === "/fixtures/13596176") return new Response(JSON.stringify({ success: true, fixture: sportFx }), { status: 200 });
    if (p.endsWith("/lineups")) return new Response(JSON.stringify({ success: true, available: false }), { status: 200 });
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  const lsOk = new LiveScore(routes({ "/date/soccer/20261213/7": DAY_13, "/date/soccer/20261212/7": { Stages: [] }, "/statistics/soccer/1793657": { Stat: [{ Tnb: 1, Xg: 3.41 }, { Tnb: 2, Xg: 0.9 }] } }), undefined, noSleep);
  const a = new AuditSources(new SportApi("k", sp), lsOk);
  await a.fixturesOnDate("EPL", "2026", "2026-12-12");
  const [d] = await a.fixtureDetails(["13596176"]);
  assert.deepEqual([d.status, d.goalsHome, d.xg], ["FT", 3, { home: 3.41, away: 0.9 }]);
  const lsBlocked = new LiveScore((async () => new Response("{}", { status: 403 })) as unknown as typeof fetch, undefined, noSleep);
  const b = new AuditSources(new SportApi("k", sp), lsBlocked);
  await b.fixturesOnDate("EPL", "2026", "2026-12-12");
  assert.equal((await b.fixtureDetails(["13596176"]))[0].xg, null);
  assert.equal(b.name, "sportapi");
});

test("SportAPI: vi tri chuan G/D/M/F va ma cau thu khong dinh ben nha/khach", async () => {
  const lu = { success: true, available: true, data: { home: { starters: [{ name: "David Raya", position: "Goalkeeper", shirt: 1, mins_played: 90 }], subs: [{ name: "P. Hincapié", position: "Substitute", shirt: 5, mins_played: 8 }] }, away: { starters: [{ name: "A. Tanaka", position: "Midfielder", shirt: 6, mins_played: 90 }], subs: [] } } };
  const f = (async (url: string) => String(url).endsWith("/lineups") ? new Response(JSON.stringify(lu)) : new Response(JSON.stringify({ success: true, fixture: sportFx }))) as unknown as typeof fetch;
  const [d] = await new SportApi("k", f).fixtureDetails(["13596176"]);
  assert.deepEqual([d.lineups!.home.starters[0].pos, d.lineups!.home.subs[0].pos, d.players![2].position, d.lineups!.home.starters[0].number], ["G", null, "M", 1]);
  assert.equal(d.players![0].id, canonPlayerId("David Raya", 1));
});

// ---- GD1: H2H ----
test("fillH2H: ghi h2h_history cho tran ghep duoc; het han muc thi dung som va khong lam hong GD1", async () => {
  const rows = [{ match_id: "20261212_EPL_man-city_chelsea", league_code: "EPL", kickoff_time_gmt7: "2026-12-12T17:30:00.000Z", home_team: "Manchester City", away_team: "Chelsea" },
    { match_id: "20261212_EPL_wolves_spurs", league_code: "EPL", kickoff_time_gmt7: "2026-12-12T17:30:00.000Z", home_team: "Wolves", away_team: "Spurs" }] as Record<string, unknown>[];
  const h2hItems = [{ date: "2026-01-08", home: "Chelsea", away: "Man City", score: "1-1", competition: "Premier League" }];
  let rem: number | null = 500;
  const src = { quota: () => ({ remaining: rem, used: 0 }),
    fixturesOnDate: async () => [{ provider: "sportapi" as const, providerFixtureId: "13596176", leagueCode: "EPL" as const, season: "2026", kickoffUtc: "2026-12-12T17:30:00Z", status: "NS" as const, homeName: "Man City", awayName: "Chelsea", goalsHome: null, goalsAway: null }],
    teamIdsFor: async () => new Map([["13596176", { home: 311, away: 352 }]]), headToHead: async () => h2hItems };
  const rep = await fillH2H(rows, src, "2026", new MemoryRepo());
  assert.deepEqual([rep.filled, rep.missing, rep.stoppedEarly], [1, 1, null]);
  assert.deepEqual(rows[0].h2h_history, h2hItems); assert.equal(rows[1].h2h_history, undefined);
  rem = 5; const r2 = await fillH2H([{ ...rows[0], h2h_history: undefined }], src, "2026", new MemoryRepo());
  assert.deepEqual([r2.filled, r2.missing, typeof r2.stoppedEarly], [0, 1, "string"]);
});

// ---- chon nguon ----
test("Chon nguon theo DATA_SOURCE: free dung LiveScore/ESPN va SportAPI; mac dinh API-Football", () => {
  assert.equal(isFree({ DATA_SOURCE: " Free " }), true); assert.equal(isFree({}), false);
  assert.equal(liveSource({ DATA_SOURCE: "free" })!.name, "livescore");
  assert.equal(liveSource({ API_FOOTBALL_KEY: "k" })!.name, "apifootball");
  assert.equal(liveSource({}), null);
  assert.equal(auditSource({ DATA_SOURCE: "free" }), null);                       // thieu SPORTAPI_KEY
  assert.equal(auditSource({ DATA_SOURCE: "free", SPORTAPI_KEY: "k" })!.name, "sportapi");
  assert.equal(h2hSource({}), undefined); assert.ok(h2hSource({ SPORTAPI_KEY: "k" }));
  assert.deepEqual([dailyLimitOf({ DATA_SOURCE: "free" }, 5000), dailyLimitOf({}, 5000), dailyLimitOf({ API_FOOTBALL_DAILY_LIMIT: "50" }, 5000)], [5000, 100, 50]);
});

// ---- nhieu cong song song ----
import { normalizeEspnLineups } from "../src/providers/espnOdds.ts";
const ABBR = ["G", "RB", "CD-R", "CD-L", "LB", "DM", "CM", "AM", "RW", "CF", "LW"];
const rosterOf = (side: "home" | "away", tag: string, starters = 11) => ({ homeAway: side, team: { displayName: side === "home" ? "Arsenal" : "Everton" }, formation: "4-3-3",
  roster: [...ABBR.slice(0, starters).map((a, i) => ({ starter: true, jersey: String(i + 1), athlete: { displayName: `${tag}${i} Name${tag}${i}` }, position: { abbreviation: a } })),
    ...[12, 13].map((n) => ({ starter: false, jersey: String(n), athlete: { displayName: `${tag}${n} Sub${tag}${n}` }, position: { abbreviation: "SUB" } }))] });
const ESPN_SUMMARY = { rosters: [rosterOf("home", "H"), rosterOf("away", "A")] };

test("ESPN doi hinh: du 11 nguoi da chinh thi nhan, doc so ao, vi tri G/D/M/F, so do; thieu thi null (truoc gio cong bo roster rong)", () => {
  const lu = normalizeEspnLineups(ESPN_SUMMARY, "Arsenal", "Everton")!;
  assert.deepEqual([lu.home.starters.length, lu.home.subs.length, lu.home.formation, lu.home.starters[0].pos, lu.home.starters[1].pos, lu.home.starters[5].pos, lu.home.starters[9].pos, lu.home.starters[0].number], [11, 2, "4-3-3", "G", "D", "M", "F", 1]);
  assert.equal(lu.home.starters[0].id, "nameh0:1");
  assert.equal(normalizeEspnLineups({ rosters: [rosterOf("home", "H", 10), rosterOf("away", "A")] }, "Arsenal", "Everton"), null);
  assert.equal(normalizeEspnLineups({ rosters: [{ homeAway: "home", roster: [] }, { homeAway: "away", roster: [] }] }, "Arsenal", "Everton"), null);   // chua cong bo
  assert.equal(normalizeEspnLineups({}, "A", "B"), null);
});

const dayRoutes = { "/date/soccer/20261213/7": DAY_13, "/date/soccer/20261214/7": DAY_14, "/date/soccer/20261212/7": { Stages: [] } };
test("Doi hinh song song: LiveScore chua co thi lay tu ESPN; hai cong deu duoc hoi cung luc; LiveScore co thi uu tien LiveScore", async () => {
  const calls: string[] = [];
  const ls = new LiveScore(routes({ ...dayRoutes /* lineups LiveScore: 404 */ }, calls), undefined, noSleep);
  const espn = new EspnOdds(routes({ "/eng.1/scoreboard": ESPN_DAY, "/eng.1/summary": ESPN_SUMMARY }, calls), undefined, noSleep);
  const fs = new FreeSources(ls, espn);
  await fs.fixturesOnDate("EPL", "2026", "2026-12-13");
  const [d] = await fs.fixtureDetails(["1793700"], { lineupsOnly: true });
  assert.equal(d.lineups?.home.starters[0].id, "nameh0:1");                              // tu ESPN
  assert.ok(calls.some((c) => c.startsWith("/lineups/soccer/1793700")) && calls.some((c) => c.startsWith("/eng.1/summary")));
  const both = new FreeSources(new LiveScore(routes({ ...dayRoutes, "/lineups/soccer/1793700": LINEUPS }), undefined, noSleep), new EspnOdds(routes({ "/eng.1/scoreboard": ESPN_DAY, "/eng.1/summary": ESPN_SUMMARY }), undefined, noSleep));
  await both.fixturesOnDate("EPL", "2026", "2026-12-13");
  assert.equal((await both.fixtureDetails(["1793700"], { lineupsOnly: true }))[0].lineups?.home.starters[0].id, "surnameh0:1");   // uu tien LiveScore
});

test("Doi hinh song song: LiveScore bi chan (403) van lay duoc doi hinh tu ESPN; ca hai chua co thi null, khong nem loi", async () => {
  const blockedLs = new LiveScore((async (u: string) => String(u).includes("/date/") ? new Response(JSON.stringify(DAY_13)) : new Response("{}", { status: 403 })) as unknown as typeof fetch, undefined, noSleep);
  const espn = new EspnOdds(routes({ "/eng.1/scoreboard": ESPN_DAY, "/eng.1/summary": ESPN_SUMMARY }), undefined, noSleep);
  const fs = new FreeSources(blockedLs, espn);
  await fs.fixturesOnDate("EPL", "2026", "2026-12-13");
  assert.equal((await fs.fixtureDetails(["1793700"], { lineupsOnly: true }))[0].lineups?.away.starters.length, 11);
  const none = new FreeSources(new LiveScore(routes(dayRoutes), undefined, noSleep), new EspnOdds(routes({ "/eng.1/scoreboard": ESPN_DAY, "/eng.1/summary": { rosters: [] } }), undefined, noSleep));
  await none.fixturesOnDate("EPL", "2026", "2026-12-13");
  assert.equal((await none.fixtureDetails(["1793700"], { lineupsOnly: true }))[0].lineups, null);
});

test("Keo nhieu cong: gop nha cai tu moi cong (khong trung ten); mot cong loi thi bo qua, cac cong con lai van chay", async () => {
  const ls = new LiveScore(routes(dayRoutes), undefined, noSleep);
  const espn = new EspnOdds(routes({ "/eng.1/scoreboard": ESPN_DAY }), undefined, noSleep);
  const ev = parseScoreboard(ESPN_DAY).find((e) => e.id === "e1")!;
  const feedB = { name: "feedB", eventsOnUtcDate: async () => [{ ...ev, id: "b1", books: [{ name: "Saba", ah: [{ line: -1, home: 1.95, away: 1.95 }], ou: [] }, { name: "DraftKings", ah: [], ou: [] }] }] };
  const broken = { name: "broken", eventsOnUtcDate: async () => { throw new ProviderError("livescore", "http", "503"); } };
  const fs = new FreeSources(ls, espn, [feedB, broken]);
  const m = await fs.oddsForLeagueDate("EPL", "2026", "2026-12-13");
  assert.deepEqual(m.get("1793700")!.map((b) => b.name), ["DraftKings", "Saba"]);
  assert.deepEqual((await fs.oddsForFixture("1793700")).map((b) => b.name), ["DraftKings", "Saba"]);
});
