import { test } from "node:test";
import assert from "node:assert/strict";
import { H2H_DECAY, h2hMatrix3D, netDiffWeighted, recencyGroups, spAdjust, spEdge } from "../engine/index.ts";
import { h2hViews, tenureStart } from "../src/pipeline/h2hContext.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { runBaseline, CCRI_FLAG } from "../src/pipeline/baseline.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";

const NOW = new Date("2026-12-05T23:00:00Z");   // 06:00 GMT+7 ngay 6/12
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test("CT3: chia nhom thoi gian 5 -> 2/2/1; NetDiff trong so 50/30/20, thieu nhom thi chia lai trong so", () => {
  assert.deepEqual([5, 4, 3, 2, 1, 0].map(recencyGroups), [[2, 2, 1], [2, 1, 1], [1, 1, 1], [1, 1], [1], []]);
  assert.deepEqual(H2H_DECAY, [0.5, 0.3, 0.2]);
  near(netDiffWeighted([3, 3, 0, 0, -3])!, 0.9);                    // (0.5*3 + 0.3*0 + 0.2*-3) / 1
  near(netDiffWeighted([2, 0])!, (0.5 * 2 + 0.3 * 0) / 0.8);         // hai tran: chi hai nhom dau
  assert.equal(netDiffWeighted([]), null);
});

test("CT3: Impact = 0.05*NetDiff + 0.05*(ti le thang HLV nha - khach); he so kep 0.90..1.10, can tu 3 lan gap; chieu HLV chi tinh tu ngay ca hai HLV cung nham chuc", () => {
  const v = (date: string, h: number, a: number) => ({ date, homeGoals: h, awayGoals: a });
  const views = [v("2026-05-01", 2, 0), v("2025-10-01", 1, 0), v("2025-03-01", 0, 1), v("2024-10-01", 1, 1), v("2024-03-01", 3, 0)];
  const none = h2hMatrix3D(views, null)!;                            // khong biet ngay nham chuc: bo chieu HLV
  assert.equal(none.mgrCurrent, null);
  near(none.impact, 0.05 * netDiffWeighted([2, 1, -1, 0, 3])!);
  const t = h2hMatrix3D(views, "2025-01-01")!;                        // 3 tran trong nhiem ky chung: nha thang 2, khach thang 1
  assert.deepEqual([t.mgrCurrent!.n, t.dims.mgrCurrent, t.dims.club, t.dims.mgrCareer], [3, 3, 5, null]);
  near(t.mgrCurrent!.homeWinRate, 2 / 3); near(t.mgrCurrent!.awayWinRate, 1 / 3);
  near(t.impact, 0.05 * t.netDiff! + 0.05 * (1 / 3));
  near(t.home, 1 + t.impact); near(t.away, 1 - t.impact);
  const big = h2hMatrix3D([v("2026-01-01", 9, 0), v("2025-06-01", 9, 0), v("2025-01-01", 9, 0)], "2020-01-01")!;
  assert.deepEqual([big.home, big.away], [1.1, 0.9]);                // kep
  assert.equal(h2hMatrix3D([], null), null);
});

test("CT3: tran lich su dao san duoc doi dung goc nhin; ten la / ti so loi thi bo qua; ngay nham chuc = ngay muon hon", () => {
  const id: Record<string, string> = { Arsenal: "arsenal", Everton: "everton" };
  const items = [
    { date: "2026-05-01", home: "Everton", away: "Arsenal", score: "1-3", competition: null },   // Arsenal thang 3-1 o san khach
    { date: "2025-10-01", home: "Arsenal", away: "Everton", score: "2-2", competition: null },
    { date: "2025-03-01", home: "Arsenal", away: "Ten La", score: "1-0", competition: null },    // khong nhan ra
    { date: "2024-10-01", home: "Arsenal", away: "Everton", score: "x", competition: null },     // ti so hong
  ];
  assert.deepEqual(h2hViews(items, "arsenal", "everton", (n) => id[n] ?? null), [{ date: "2026-05-01", homeGoals: 3, awayGoals: 1 }, { date: "2025-10-01", homeGoals: 2, awayGoals: 2 }]);
  assert.equal(tenureStart("2020-01-01", "2021-06-30"), "2021-06-30");
  assert.equal(tenureStart("2020-01-01", null), null);
});

test("CT5: SP_Edge = (att - xGA)nha - (att - xGA)khach; cong vao xG moi ben 0.25*Edge, kep +-0.25", () => {
  near(spEdge({ att: 0.5, xga: 0.2 }, { att: 0.3, xga: 0.3 }), 0.3);
  assert.deepEqual(spAdjust(0.4), { home: 0.1, away: -0.1 });
  assert.deepEqual(spAdjust(5), { home: 0.25, away: -0.25 });
});

function fdFetch(map: Record<string, unknown[]>): typeof fetch {
  return async (input) => { const code = /competitions\/(\w+)\/matches/.exec(String(input))?.[1] ?? ""; return new Response(JSON.stringify({ matches: map[code] ?? [] }), { status: 200 }); };
}
const upcoming = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
const item = (date: string, home: string, away: string, score: string) => ({ date, home, away, score, competition: "Premier League" });
const lsFx = { provider: "livescore" as const, providerFixtureId: "1", leagueCode: "EPL" as const, season: "2026", kickoffUtc: "2026-12-06T12:30:00Z", status: "NS" as const, homeName: "Arsenal", awayName: "Everton", goalsHome: null, goalsAway: null };
const h2hSrc = (items: ReturnType<typeof item>[]) => ({ quota: () => ({ remaining: null, used: 0 }), fixturesOnDate: async () => [lsFx], teamIdsFor: async (ids: string[]) => new Map(ids.map((i) => [i, { home: 1, away: 2 }])), headToHead: async () => items });
const clubs = () => CLUBS.map((c) => c.club_id === "arsenal" ? { ...c, coach_since: "2020-01-01" } : c.club_id === "everton" ? { ...c, coach_since: "2021-01-01" } : c);
const run = async (extra: Record<string, unknown>) => {
  const repo = new MemoryRepo(clubs());
  const rep = await runBaseline({ repo, providers: [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), ...upcoming] }))], now: NOW, leagues: ["EPL"], season: "2026", ...extra } as never);
  return { rep, row: repo.baselines.get("20261206_EPL_arsenal_everton")! };
};

test("GD1: CT3 dung H2H (da dien truoc khi tinh) de chinh lambda; khong co H2H thi giu nguyen CT1+CT2; payload ghi he so", async () => {
  const base = await run({});
  assert.deepEqual(base.row.baseline_payload, { dc_rho: -0.1 });   // khong co ngu canh: payload chi ghi rho Dixon-Coles da dung
  assert.deepEqual(base.rep.formulas, { h2h3d: { applied: 0, none: 1 }, spEdge: { applied: 0, none: 1 }, ccri: { applied: 0, flagged: 0, none: 1 } });
  const winsHome = [item("2026-05-01", "Arsenal", "Everton", "4-0"), item("2025-10-01", "Everton", "Arsenal", "0-4"), item("2025-03-01", "Arsenal", "Everton", "4-0"), item("2024-10-01", "Everton", "Arsenal", "0-4"), item("2024-03-01", "Arsenal", "Everton", "4-0")];
  const withH2h = await run({ h2h: h2hSrc(winsHome) });
  assert.equal(withH2h.rep.formulas!.h2h3d.applied, 1);
  assert.ok(Number(withH2h.row.xg_home_baseline) > Number(base.row.xg_home_baseline), "lambda nha tang");
  assert.ok(Number(withH2h.row.xg_away_baseline) < Number(base.row.xg_away_baseline), "lambda khach giam");
  assert.ok(Number(withH2h.row.poisson_home_win_prob) > Number(base.row.poisson_home_win_prob));
  const p = (withH2h.row.baseline_payload as { h2h3d: { homeFactor: number; awayFactor: number; mgrCurrent: { n: number; homeWinRate: number }; dims: { mgrCareer: null } } }).h2h3d;
  assert.deepEqual([p.homeFactor, p.awayFactor, p.mgrCurrent.n, p.mgrCurrent.homeWinRate, p.dims.mgrCareer], [1.1, 0.9, 5, 1, null]);
});

test("GD1: CT5 cong SP_Edge thang vao xG baseline (kep +-0.25); CT10 ghi CCRI, >= 7.5 thi bat nhan canh bao; khong co nguon thi de trong", async () => {
  const a = await run({});
  const b = await run({ setPieces: async () => ({ home: { att: 3, xga: 0 }, away: { att: 0, xga: 3 } }) });   // Edge = 6 -> kep +0.25 / -0.25
  assert.equal(b.rep.formulas!.spEdge.applied, 1);
  near(Number(b.row.xg_home_baseline) - Number(a.row.xg_home_baseline), 0.25, 0.011);
  near(Number(b.row.xg_away_baseline) - Number(a.row.xg_away_baseline), -0.25, 0.011);
  const cool = await run({ cardRisk: async () => ({ yellowRefAvg: 4.5, redRefAvg: 0.2, foulsHome: 12, foulsAway: 12 }) });   // 2.7 + 0.3 + 3.6 = 6.6
  assert.equal(cool.row.composite_card_risk_index, 6.6);
  assert.deepEqual([cool.rep.formulas!.ccri.flagged, (cool.row.baseline_payload as { flags?: string[] }).flags], [0, undefined]);
  const hot = await run({ cardRisk: async () => ({ yellowRefAvg: 5.5, redRefAvg: 0.3, foulsHome: 13, foulsAway: 13 }) });    // 3.3 + 0.45 + 3.9 = 7.65
  assert.equal(hot.row.composite_card_risk_index, 7.65);
  assert.deepEqual([hot.rep.formulas!.ccri.flagged, (hot.row.baseline_payload as { flags: string[] }).flags], [1, [CCRI_FLAG]]);
  assert.equal(a.row.composite_card_risk_index, undefined);
});

test("GD1: CT1 tinh tu 10 tran moi dau truong + Elo; doi Elo cao hon va doi thu manh hon duoc loi", async () => {
  const { EloTable } = await import("../src/pipeline/elo.ts");
  const elo = new EloTable({ asOf: "2026-12-17", clubs: [["ENG", "Arsenal", 2000], ["ENG", "Everton", 1600], ["ENG", "Leeds", 1700]] });
  const games = Array.from({ length: 10 }, (_, i) => ({ date: `2026-11-${10 + i}`, opponent: "Leeds United", gf: 2, ga: 1, atHome: i % 2 === 0, competition: "England FA Cup" }));
  const h2hExtra = { fixturesOnDate: async () => [{ providerFixtureId: "1", homeName: "Arsenal", awayName: "Everton", kickoffUtc: "2026-12-06T15:00:00.000Z" }], headToHead: async () => [], form: async () => ({ home: games, away: games }) };
  const { row } = await run({ elo, h2hExtra });
  const ct1 = (row.baseline_payload as { ct1: { refElo: number; games: number[] } }).ct1;
  assert.deepEqual([ct1.refElo, ct1.games], [1800, [10, 10]]);
  const same = await run({ elo: new EloTable({ asOf: "x", clubs: [["ENG", "Arsenal", 1800], ["ENG", "Everton", 1800], ["ENG", "Leeds", 1700]] }), h2hExtra });
  assert.ok(Number(row.xg_home_baseline) > Number(same.row.xg_home_baseline), "cung phong do, cung moc: doi Elo cao hon co xG cao hon");
  assert.equal(row.xg_source, "goals_based");
});

test("Elo: thieu thi uoc luong theo nuoc; doc trang xep hang va robots.txt", async () => {
  const { EloTable } = await import("../src/pipeline/elo.ts");
  const { parseRanking, robotsAllows } = await import("../src/pipeline/eloPage.ts");
  const t = new EloTable({ asOf: "x", clubs: [["TUR", "Galatasaray", 1700], ["TUR", "Bodrum", 1300], ["AND", "Escaldes", 1000]] });
  // Elo uoc luong = TB cua hang do (bang qua nho: TB ca nuoc ha 100/bac); khong ro nuoc: TB hang dau cac nuoc (o day: TB ca bang).
  assert.deepEqual([t.estimate("Turkey Super Lig"), t.estimate("Turkey Turkish Cup"), t.estimate("Conference League League Stage")], [1500, 1400, 1333]);
  assert.deepEqual([t.estimate("Turkey 1. Lig"), t.estimate("Turkey 2. Lig"), t.estimate("Turkey Super Lig")], [1400, 1300, 1500]);
  assert.deepEqual([t.estimateFor("Turkey Super Lig").tier, t.estimateFor("Turkey Turkish Cup").tier, t.estimateFor("Conference League League Stage").tier], [0, 1, null]);
  const html = '<tr><td class="l"><a href="https://clubelo.com/ESP"><img></a> <small> 1 </small><a href="https://clubelo.com/Barcelona">Barcelona<span></span> </a></td><td class="r">2051</td><td class="r">+0.26</td></tr>';
  assert.deepEqual(parseRanking(html), [["ESP", "Barcelona", 2051]]);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /", "/Ranking"), false);
  assert.equal(robotsAllows("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /api", "/Ranking"), true);
});

test("CT1 (8 giai): thieu / duoi 6 tran phong do van tinh, co ve gia tri tham chieu theo Elo; doi manh hon van loi; 0 tran van ra so", async () => {
  const { EloTable } = await import("../src/pipeline/elo.ts");
  const { predictFromForm, formStrength, formLeagueStats } = await import("../src/pipeline/form.ts");
  const elo = new EloTable({ asOf: "x", clubs: [["NED", "Ajax", 1800], ["ENG", "Leeds", 1700], ["ENG", "Arsenal", 2000], ["ENG", "Everton", 1600]] });
  const DEFAULT_LEAGUE_STATS = { homeAvg: 1.5, awayAvg: 1.2, avgGoals: 1.35, matches: 50 };
  const g = (n: number) => Array.from({ length: n }, (_, i) => ({ date: `2026-11-${10 + i}`, opponent: "Leeds United", gf: 2, ga: 1, atHome: true, competition: "England FA Cup" }));
  assert.equal(formStrength([], 1800, elo), null, "khong prior va 0 tran: khong doan");
  const full = predictFromForm({ home: g(10), away: g(10) }, 2000, 1600, elo, DEFAULT_LEAGUE_STATS)!;
  const few = predictFromForm({ home: g(3), away: g(3) }, 2000, 1600, elo, DEFAULT_LEAGUE_STATS)!;
  const none = predictFromForm({ home: [], away: [] }, 2000, 1600, elo, DEFAULT_LEAGUE_STATS)!;
  assert.deepEqual([full.partial, few.partial, none.partial], [false, true, true]);
  assert.deepEqual([few.pred.nHome, none.pred.nHome], [3, 0]);
  for (const r of [full, few, none]) { assert.ok(r.pred.lambdaHome > 0 && r.pred.lambdaAway > 0); assert.ok(Math.abs(r.pred.homePct + r.pred.drawPct + r.pred.awayPct - 100) < 0.11); }
  assert.ok(none.pred.lambdaHome > none.pred.lambdaAway, "khong co phong do: chenh Elo 2000 vs 1600 + san nha van nghieng ve doi manh");
  const flip = predictFromForm({ home: [], away: [] }, 1600, 2000, elo, DEFAULT_LEAGUE_STATS)!;
  assert.ok(flip.pred.awayPct > flip.pred.homePct, "doi khach manh hon thi xac suat thang cao hon");
  const ls = formLeagueStats([{ team: "A", games: g(2) }])!;
  assert.deepEqual([ls.matches, ls.homeAvg, ls.awayAvg], [2, 2, 1], "chi trung binh that, khong tron gia tri mac dinh");
  assert.equal(formLeagueStats([{ team: "A", games: [] }]), null, "khong co tran nao: null, tran de trong");
});

test("GD1: co Elo ma khong lay duoc phong do (LiveScore loi) thi van co xG/Poisson, ghi ly do vao payload", async () => {
  const { EloTable } = await import("../src/pipeline/elo.ts");
  const elo = new EloTable({ asOf: "x", clubs: [["ENG", "Arsenal", 2000], ["ENG", "Everton", 1600]] });
  const h2hExtra = { fixturesOnDate: async () => [], headToHead: async () => [], form: async () => null };
  const { row } = await run({ elo, h2hExtra });
  assert.ok(row.xg_home_baseline != null && row.poisson_home_win_prob != null);
  assert.equal(row.data_status, "[DU LIEU CHUAN]");
});

test("LiveScore: phong do bo sung tu trang ket qua cua doi (team/<slug>/<id>/results); doc theo JSON, bo giao huu va tran chua da", async () => {
  const { parseTeamResultsPage, LiveScore, teamResultsUrl } = await import("../src/providers/liveScore.ts");
  const ev = (d: string, h: string, a: string, hs: string, as: string, code = "FT", stage = { stageName: "Eredivisie", countryName: "Netherlands" }) => ({ startDateTimeString: d, homeName: h, awayName: a, homeScore: hs, awayScore: as, statusCode: code, stage });
  const data = { props: { pageProps: { anything: { nested: [{ events: [
    ev("20261201190000", "Ajax", "Utrecht", "3", "1"), ev("20261124190000", "Heerenveen", "Ajax", "0", "0"),
    ev("20261120190000", "Ajax", "Test XI", "5", "0", "FT", { stageName: "Club Friendlies", countryName: "World" }),
    ev("20261230190000", "Ajax", "PSV", "", "", "NS"), ev("20261201190000", "Ajax", "Utrecht", "3", "1"),
  ] }] } } } };
  const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`;
  const got = parseTeamResultsPage(html, "Ajax", "2026-12-17T20:00:00Z")!;
  assert.deepEqual(got.map((x) => [x.date, x.opponent, x.gf, x.ga, x.atHome]), [["2026-12-01", "Utrecht", 3, 1, true], ["2026-11-24", "Heerenveen", 0, 0, false]]);
  assert.equal(parseTeamResultsPage("<html></html>", "Ajax", "2026-12-17T20:00:00Z"), null);
  assert.equal(teamResultsUrl("Ajax", "3476"), "https://www.livescore.com/en/football/team/ajax/3476/results/");
  // form(): trang tran 404 -> lay tu trang doi theo ma doi
  const urls: string[] = [];
  const fetchImpl = (async (u: string) => { urls.push(String(u)); return String(u).includes("/team/ajax/3476/") ? new Response(html, { status: 200 }) : new Response("", { status: 404 }); }) as unknown as typeof fetch;
  const ls = new LiveScore(fetchImpl, undefined, async () => {});
  const f = await ls.form({ provider: "livescore", providerFixtureId: "9", leagueCode: "C3", season: "2026", kickoffUtc: "2026-12-17T20:00:00Z", status: "NS", homeName: "Ajax", awayName: "Getafe", homeTeamId: "3476", goalsHome: null, goalsAway: null });
  assert.equal(f.home.length, 2);
  assert.deepEqual(f.away, [], "doi khach khong co ma doi: khong goi, de rong thay vi doan");
});

test("xG that: doi thu KHONG cung giai duoc hieu chinh theo Elo (thap hon moc: xG giam, xGA tang); cung giai giu nguyen; khong co eloRef thi = 1", async () => {
  const { xgStrength } = await import("../src/pipeline/strength.ts");
  const g = (oppId: string | null, oppElo: number | null | undefined) => Array.from({ length: 6 }, (_, i) => ({ teamId: "T", oppId, date: `2026-11-${10 + i}`, xg: 2, xga: 0.5, spXg: null, spXga: null, oppElo }));
  const avgs = new Map([["LG", { gf: 1.5, ga: 1.5, n: 10 }]]);
  const raw = xgStrength(g("X", undefined), avgs, 1.5)!;
  assert.deepEqual([raw.attack, raw.defence], [2, 0.5], "khong eloRef: he so 1");
  assert.deepEqual([xgStrength(g("X", null), avgs, 1.5, 6, 1800)!.attack, xgStrength(g("X", undefined), avgs, 1.5, 6, 1800)!.attack], [2, 2], "doi thu khong co Elo: he so 1");
  const weak = xgStrength(g("X", 1650), avgs, 1.5, 6, 1800)!, strong = xgStrength(g("X", 1950), avgs, 1.5, 6, 1800)!;
  assert.ok(weak.attack < 2 && weak.defence > 0.5, "doi thu yeu hon moc: xG giam, xGA tang");
  assert.ok(strong.attack > 2 && strong.defence < 0.5, "doi thu manh hon moc: xG tang, xGA giam");
  assert.ok(Math.abs(weak.attack - 2 * 10 ** (-150 / 1200)) < 1e-9 && Math.abs(weak.defence - 0.5 * 10 ** (150 / 1200)) < 1e-9);
  const same = xgStrength(g("LG", 1500), avgs, 1.5, 6, 1800)!;
  assert.deepEqual([same.attack, same.defence], [2, 0.5], "cung giai: dung xGA/xG cua giai (=1 khi bang TB), khong dung Elo");
});

test("Elo thieu: C1/C2/C3 = Elo TB giai cao nhat cua nuoc; hang duoi trong nuoc tru 100 moi hang; cung hang = 1", async () => {
  const { EloTable } = await import("../src/pipeline/elo.ts");
  const { formStrength } = await import("../src/pipeline/form.ts");
  const clubs: [string, string, number][] = [];
  for (let i = 0; i < 14; i++) clubs.push(["GRE", `Gr${i}`, 1665 - i * 10]);   // 14 CLB giai cao nhat, TB = 1600
  for (let i = 0; i < 4; i++) clubs.push(["GRE", `GrLow${i}`, 1400 - i * 10]);   // CLB hang duoi lan trong bang: khong tinh vao TB giai cao nhat
  for (let i = 0; i < 20; i++) clubs.push(["ENG", `En${i}`, 1900 - i * 10]);     // TB = 1805
  const t = new EloTable({ asOf: "x", clubs });
  assert.deepEqual([t.estimateTier("GRE", 0), t.estimateTier("GRE", 1), t.estimateTier("Greece", 2)], [1600, 1500, 1400], "H1 1600, H2 1500, H3 1400");
  assert.equal(t.estimateTier("ENG", 0), 1805);
  const mk = (competition: string) => Array.from({ length: 6 }, (_, i) => ({ date: `2026-11-${10 + i}`, opponent: "Khong Co Elo", gf: 2, ga: 1, atHome: true, competition }));
  const cup = formStrength(mk("England FA Cup"), 1800, t)!, same = formStrength(mk("England Premier League"), 1800, t)!;
  assert.ok(cup.attack < 2 && cup.defence > 1, "cup trong nuoc vs hang duoi (1805-100 < moc 1800): xG giam, xGA tang");
  assert.deepEqual([same.attack, same.defence], [2, 1], "cung hang: he so = 1");
});

test("Elo: nuoc cua CLB lay tu bang Elo; Elo uoc luong theo ma nuoc", async () => {
  const { EloTable } = await import("../src/pipeline/elo.ts");
  const t = new EloTable({ asOf: "x", clubs: [["GRE", "Panathinaikos", 1684], ["GRE", "Olympiakos", 1742], ["GRE", "AEK", 1702], ["GRE", "Aris", 1550], ["ENG", "Brighton", 1890]] });
  assert.deepEqual([t.countryOf("Panathinaikos"), t.countryOf("Brighton & Hove Albion"), t.countryOf("Khong Co")], ["GRE", "ENG", null]);
  assert.equal(t.estimateTier("GRE", 0), t.estimateTier("Greece", 0), "ma nuoc va ten nuoc cho cung ket qua");
  assert.equal(t.estimateTier("GRE", 0), Math.round((1684 + 1742 + 1702 + 1550) / 4), "bang co duoi N CLB: TB cac CLB co");
});
