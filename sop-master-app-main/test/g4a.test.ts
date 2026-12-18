import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFootball } from "./legacySource.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { runResults } from "../src/pipeline/results.ts";
import { advancedClubOf } from "../src/pipeline/advance.ts";
import { computeTable, effectiveRanking, motivationOf, ZONES } from "../src/pipeline/standings.ts";
import type { FixtureRow } from "../src/repo.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";
import { fakeApiFootball } from "./fakeApiFootball.ts";
import type { DetailOpts, FxDef } from "./fakeApiFootball.ts";

const FX: FxDef[] = [{ id: 7001, home: "Arsenal", away: "Everton", date: "2026-12-06T15:00:00+00:00" }];
const ID1 = "20261206_EPL_arsenal_everton", ID2 = "20261206_EPL_chelsea_brentford", ID3 = "20261206_EPL_everton_chelsea";
const NOW = new Date("2026-12-06T17:30:00Z");
const fd = (status: string, gh: number, ga: number): typeof fetch => async () => new Response(JSON.stringify({ matches: [{ id: 9001, utcDate: "2026-12-06T15:00:00Z", status,
  homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: gh, away: ga } } }] }), { status: 200 });
const base = (id: string, ko: string, h: string, a: string) => ({ match_id: id, kickoff_time_gmt7: ko, league_code: "EPL", league_name: "Premier League", match_title: `${h} vs ${a}`, home_team: h, away_team: a, poisson_home_win_prob: 50, poisson_draw_prob: 25, poisson_away_win_prob: 25 });
function seed(repo: MemoryRepo) {
  repo.baselines.set(ID1, base(ID1, "2026-12-06T22:00:00+07:00", "Arsenal", "Everton"));
  repo.lockins.set(ID1, { match_id: ID1, execution_status: "FINAL_LOCKED", official_lineup_check: true, home_lineup_starters: [{ id: "100", role: "GK" }], away_lineup_starters: [{ id: "200", role: "GK" }] });
}
const details = (d: Record<number, DetailOpts>) => new ApiFootball("k", fakeApiFootball({ fixtures: FX, details: d }).fetch);

test("GD4a: ghi ti so VA phut thi dau ngay sau FT; chay lai khong goi nguon nua", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
  const r = await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 2, 0))], now: NOW, season: "2026", details: details({ 7001: { status: "FT", gh: 2, ga: 0, xg: [2.1, 0.6] } }) });
  assert.equal(r.audited, 1); assert.equal(repo.audits.get(ID1)!.ft_score_actual, "2-0");
  assert.equal(r.minutes.logged, 1, JSON.stringify(r));
  assert.equal(repo.minutes.length, 22);
  const gk = repo.minutes.find((m) => m.player_id === "af:100")!;
  assert.equal(gk.role, "GK"); assert.equal(gk.club_id, "arsenal"); assert.equal(gk.match_date, "2026-12-06");
  assert.equal(repo.scanRows.find((s) => s.stage === "G4A_MIN")!.ok, true);
  const again = await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 2, 0))], now: new Date(NOW.getTime() + 900000), season: "2026", details: details({}) });
  assert.equal(again.pending, 0); assert.equal(again.minutes.pending, 0); assert.equal(again.minutes.logged, 0);
});

test("GD4a: nguon chi tiet chua co cau thu thi ti so van ghi, phut thu lai sau 60 phut", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
  const r = await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 2, 0))], now: NOW, season: "2026", details: details({ 7001: { status: "NS" } }) });
  assert.equal(r.audited, 1); assert.equal(r.minutes.logged, 0); assert.equal(repo.minutes.length, 0);
  assert.equal(repo.scanRows.find((s) => s.stage === "G4A_MIN")!.ok, false);
  const soon = await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 2, 0))], now: new Date(NOW.getTime() + 900000), season: "2026", details: details({ 7001: { status: "FT", gh: 2, ga: 0 } }) });
  assert.equal(soon.minutes.pending, 0, "chua den 60 phut thi chua hoi lai");
  repo.clock = new Date(NOW.getTime() + 70 * 60000);
  const late = await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 2, 0))], now: new Date(NOW.getTime() + 70 * 60000), season: "2026", details: details({ 7001: { status: "FT", gh: 2, ga: 0 } }) });
  assert.equal(late.minutes.logged, 1); assert.equal(repo.minutes.length, 22);
});

test("GD4a: khong co nguon chi tiet thi bo qua buoc phut, ti so van ghi", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
  const r = await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 1, 1))], now: NOW, season: "2026" });
  assert.equal(r.audited, 1); assert.equal(r.minutes.logged, 0); assert.equal(repo.minutes.length, 0);
});

const ef = (id: string, h: string, a: string, gh: number, ga: number, kickoff: string, league = "EPL"): FixtureRow => ({ provider: "p", provider_fixture_id: id, league_code: league, season: "2026", kickoff_utc: kickoff,
  status: "FT", home_name: h, away_name: a, home_club_id: h, away_club_id: a, goals_home: gh, goals_away: ga });

test("GD4a: ket qua cap nhat BXH va phat Live Standings Trigger cho tran con lai cua vong (bo qua dong da FINAL_LOCKED)", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
  repo.baselines.set(ID2, base(ID2, "2026-12-07T03:00:00+07:00", "Chelsea", "Brentford"));
  repo.baselines.set(ID3, base(ID3, "2026-12-07T03:30:00+07:00", "Everton", "Chelsea"));
  repo.lockins.set(ID3, { match_id: ID3, execution_status: "FINAL_LOCKED", official_lineup_check: true });
  // 19 vong hoa 0-0 truoc do (da 19/38 tran = 50% mua)
  const old: FixtureRow[] = [];
  for (let i = 0; i < 19; i++) { const d = `2026-08-${String(i + 1).padStart(2, "0")}T19:00:00Z`; old.push(ef(`a${i}`, "arsenal", "everton", 0, 0, d), ef(`c${i}`, "chelsea", "brentford", 0, 0, d)); }
  await repo.upsertFixtures(old);
  const r = await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 0, 1))], now: NOW, season: "2026" });   // Arsenal thua
  assert.deepEqual(r.standings.leagues, ["EPL"]); assert.equal(r.standings.triggers, 1);
  const ev = repo.standings.get("league_standings|EPL|2026|everton")!;
  assert.equal(ev.position, 1); assert.equal(ev.points, 22); assert.equal(ev.played, 20);
  const t = repo.triggers.get(ID2)!;
  assert.equal(t.motivation_home, 1.15, JSON.stringify(t.reason)); assert.equal(t.motivation_away, 1.15);   // Arsenal (cung nhom dua suat C1) vua thua o cung vong
  assert.equal(repo.triggers.has(ID3), false, "dong da FINAL_LOCKED khong doi");
  assert.equal(repo.triggers.has(ID1), false, "tran da da khong phai tran con lai");
});

test("GD4a: dau mua (chua da 50% so tran) thi tran con lai khong co he so", async () => {
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
  repo.baselines.set(ID2, base(ID2, "2026-12-07T03:00:00+07:00", "Chelsea", "Brentford"));
  await repo.upsertFixtures([ef("o1", "chelsea", "brentford", 0, 0, "2026-08-01T19:00:00Z")]);
  await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 0, 1))], now: NOW, season: "2026" });
  assert.equal(repo.triggers.get(ID2)!.motivation_home, 1);
});

test("Hiep phu: tat toan theo ti so 90 phut; chi co ti so cuoi thi chua ghi (khong doan); ti so hiep phu chi de biet doi di tiep", async () => {
  const mk = (score: unknown): typeof fetch => async () => new Response(JSON.stringify({ matches: [{ id: 9001, utcDate: "2026-12-06T15:00:00Z", status: "FINISHED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score }] }), { status: 200 });
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
  const r = await runResults({ repo, providers: [new FootballData("t", mk({ duration: "EXTRA_TIME", fullTime: { home: 2, away: 1 }, regularTime: { home: 1, away: 1 } }))], now: NOW, season: "2026" });
  assert.equal(r.audited, 1); assert.equal(repo.audits.get(ID1)!.ft_score_actual, "1-1");
  const row = [...repo.fixtures.values()][0];
  assert.equal(row.decided_in, "AET"); assert.equal(row.et_goals_home, 2); assert.equal(row.et_goals_away, 1);
  const repo2 = new MemoryRepo(CLUBS); repo2.clock = NOW; seed(repo2);
  const r2 = await runResults({ repo: repo2, providers: [new FootballData("t", mk({ duration: "PENALTY_SHOOTOUT", fullTime: { home: 1, away: 1 } }))], now: NOW, season: "2026" });
  assert.equal(r2.audited, 0); assert.equal(r2.notFinalYet, 1);
});

const fx = (h: string, a: string, gh: number, ga: number, day: number): FixtureRow => ({ provider: "p", provider_fixture_id: `${h}${a}${day}`, league_code: "C1", season: "2026",
  kickoff_utc: `2026-09-${String(day).padStart(2, "0")}T19:00:00Z`, status: "FT", home_name: h, away_name: a, home_club_id: h, away_club_id: a, goals_home: gh, goals_away: ga });

test("BXH: diem, hieu so, ban thang; cup chi tinh 8 tran dau cua moi doi", () => {
  const t = computeTable([fx("a", "b", 2, 0, 1), fx("c", "a", 1, 1, 2), fx("b", "c", 0, 3, 3)]);
  assert.deepEqual(t.map((r) => [r.teamId, r.points, r.gd]), [["c", 4, 3], ["a", 4, 2], ["b", 0, -5]]);
  const many = Array.from({ length: 10 }, (_, i) => fx("a", "b", 1, 0, i + 1));
  assert.equal(computeTable(many, 8).find((r) => r.teamId === "a")!.played, 8);
});

const league20 = (played = 25) => Array.from({ length: 20 }, (_, i) => ({ teamId: `t${i + 1}`, played, points: 60 - i * 2, gf: 20, ga: 20, gd: 0, position: i + 1 }));   // t17 = 28 diem (moc an toan), t18 = 26, t19 = 24, t20 = 22

test("Cong thuc 6 (tru hang): 1.20 khi doi thu cung nhom thang va con <= 3 diem toi moc an toan; xa hon, khong ai thang, hoac dau mua thi 1.0", () => {
  const z = ZONES.EPL, win19 = [{ homeId: "t19", awayId: "t5", gh: 1, ga: 0 }];
  assert.equal(motivationOf(league20(), "t18", z, win19).factor, 1.2);          // cach moc an toan (t17) 2 diem
  assert.equal(motivationOf(league20(), "t20", z, win19).factor, 1.0);          // cach 6 diem: chua can thang
  assert.equal(motivationOf(league20(), "t18", z, []).factor, 1.0);             // khong doi thu nao thang
  assert.equal(motivationOf(league20(10), "t18", z, win19).factor, 1.0);        // moi da 10/38 tran: dau mua
});

test("Cong thuc 6 (dua top): 1.15 khi doi thu dua cung moc (vo dich / C1 / C2-C3) thua; doi chua co trong bang thi 1.0", () => {
  const z = ZONES.EPL, lose2 = [{ homeId: "t2", awayId: "t9", gh: 0, ga: 1 }];
  assert.equal(motivationOf(league20(), "t1", z, lose2).factor, 1.15);          // vo dich: t2 (cach dinh 2 diem) vua thua
  assert.equal(motivationOf(league20(), "t4", z, [{ homeId: "t5", awayId: "t9", gh: 0, ga: 2 }]).factor, 1.15);   // C1: t5 sat moc thua
  assert.equal(motivationOf(league20(), "t1", z, []).factor, 1.0);
  assert.equal(motivationOf(league20(), "tX", z, lose2).factor, 1.0);
});

test("Cup: het league phase thi 1.0 (C1/C2 = 8 tran, C3 = 6 tran)", () => {
  const cupT = (played: number) => Array.from({ length: 12 }, (_, i) => ({ teamId: `t${i + 1}`, played, points: 15 - Math.floor(i / 2), gf: 1, ga: 1, gd: 0, position: i + 1 }));
  const res = [{ homeId: "t3", awayId: "t4", gh: 0, ga: 1 }];
  assert.equal(motivationOf(cupT(8), "t8", ZONES.C1, res).factor, 1.0);
  assert.equal(motivationOf(cupT(7), "t8", ZONES.C1, res).factor, 1.15);
  assert.equal(motivationOf(cupT(6), "t8", ZONES.C3, res).factor, 1.0);
  assert.equal(motivationOf(cupT(5), "t8", ZONES.C3, res).factor, 1.15);
});

test("Vo dich cup chau Au: hang trong nuoc thap hon suat nam sau thi bi loai khoi bang xet, suat ben duoi don len", () => {
  const z = ZONES.EPL, t = league20();
  const out = effectiveRanking(t, z, [{ teamId: "t6", entry: "C1" }]);          // t6 (hang C2/C3, Anh co 5 suat C1) vo dich C2 -> vao C1
  assert.ok(out.removed.has("t6")); assert.equal(out.rows.length, 19); assert.equal(out.rows.find((r) => r.teamId === "t7")!.position, 6);
  assert.equal(effectiveRanking(t, z, [{ teamId: "t2", entry: "C1" }]).removed.size, 0);   // da trong vung C1: khong doi
  assert.equal(effectiveRanking(t, z, [{ teamId: "t6", entry: "EURO" }]).removed.size, 0); // vo dich C3 -> C2, da co suat chau Au
  assert.equal(motivationOf(t, "t6", z, [], [{ teamId: "t6", entry: "C1" }]).factor, 1.0);
});

test("Con dua duoc hay khong: doi het kha nang toan hoc voi toi moc thi khong tinh la doi thu cung nhom", () => {
  const z = ZONES.EPL, t = league20(36);   // con 2 tran = toi da 6 diem; t1 = 60, t2 = 58, t6 = 50
  assert.equal(motivationOf(t, "t1", z, [{ homeId: "t2", awayId: "t9", gh: 0, ga: 1 }]).factor, 1.15);   // t2 con voi toi dinh
  assert.equal(motivationOf(t, "t1", z, [{ homeId: "t6", awayId: "t9", gh: 0, ga: 1 }]).factor, 1.0);    // t6 khong con co hoi vo dich
  assert.equal(motivationOf(t, "t18", z, [{ homeId: "t12", awayId: "t4", gh: 1, ga: 0 }]).factor, 1.0);  // t12 da an toan ve toan hoc
  assert.equal(ZONES.EPL.c1, 5); assert.equal(ZONES.LIGUE_1.c1, 3);
});

const cupFx = (id: string, h: string, a: string, gh: number, ga: number, kickoff: string, extra: Partial<FixtureRow> = {}): FixtureRow => ({ ...ef(id, h, a, gh, ga, kickoff, "C1"), ...extra });

test("Cup loai truc tiep: bien CLB di tiep (luan luu, hiep phu, tong hai luot)", () => {
  const pen = cupFx("f", "x", "y", 1, 1, "2027-05-30T19:00:00Z", { decided_in: "PEN", et_goals_home: 1, et_goals_away: 1, pen_goals_home: 3, pen_goals_away: 4 });
  assert.equal(advancedClubOf(pen, [pen]), "y");                                    // da luan luu: doi khach thang 4-3
  const noPen = { ...pen, pen_goals_home: null, pen_goals_away: null };
  assert.equal(advancedClubOf(noPen, [noPen]), null);                               // nguon khong co ti so luan luu: khong doan
  const et = cupFx("e", "x", "y", 1, 1, "2027-05-30T19:00:00Z", { decided_in: "AET", et_goals_home: 2, et_goals_away: 1 });
  assert.equal(advancedClubOf(et, [et]), "x");                                      // 90' hoa, hiep phu x thang
  const l1 = cupFx("l1", "y", "x", 2, 0, "2027-03-10T19:00:00Z"), l2 = cupFx("l2", "x", "y", 2, 0, "2027-03-17T19:00:00Z");
  assert.equal(advancedClubOf(l2, [l1, l2]), null);                                 // tong 2-2, khong luan luu: chua xac dinh
  const l2b = cupFx("l2b", "x", "y", 3, 0, "2027-03-17T19:00:00Z");
  assert.equal(advancedClubOf(l2b, [l1, l2b]), "x");                                // tong 3-2
  const l2p = cupFx("l2p", "x", "y", 2, 0, "2027-03-17T19:00:00Z", { decided_in: "PEN", et_goals_home: 2, et_goals_away: 0, pen_goals_home: 2, pen_goals_away: 4 });
  assert.equal(advancedClubOf(l2p, [l1, l2p]), "y");                                // tong 2-2 -> luan luu
  assert.equal(advancedClubOf(l1, [l1, l2b]), undefined);                           // luot di khong ap dung
  assert.equal(advancedClubOf(ef("ko", "a", "b", 2, 1, "2026-09-20T19:00:00Z", "C1"), []), undefined);   // league phase
});

test("football-data luan luu: ti so het hiep phu = regularTime + extraTime (fullTime co ca luan luu); ghi CLB di tiep", async () => {
  const mk = (score: unknown): typeof fetch => async () => new Response(JSON.stringify({ matches: [{ id: 9001, utcDate: "2026-12-06T15:00:00Z", status: "FINISHED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score }] }), { status: 200 });
  const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
  const f = await new FootballData("t", mk({ duration: "PENALTY_SHOOTOUT", fullTime: { home: 6, away: 5 }, regularTime: { home: 1, away: 1 }, extraTime: { home: 0, away: 0 }, penalties: { home: 5, away: 4 } })).fixturesForSeason("EPL", "2026");
  assert.equal(f[0].goalsHome, 1); assert.equal(f[0].extra!.finalHome, 1); assert.equal(f[0].extra!.penHome, 5); assert.equal(f[0].extra!.penAway, 4);
});

test("Suat chau Au doc tu bang euro_spots; bang chua ton tai (loi) thi dung ZONES mac dinh, khong lam hong GD4a", async () => {
  const run = async (breakTable: boolean) => {
    const repo = new MemoryRepo(CLUBS); repo.clock = NOW; seed(repo);
    let calls = 0;
    repo.euroSpots = async () => { calls++; if (breakTable) throw new Error("relation euro_spots does not exist"); return [{ league_code: "EPL", c1_spots: 4, euro_spots: 3 }]; };
    repo.baselines.set(ID2, base(ID2, "2026-12-07T03:00:00+07:00", "Chelsea", "Brentford"));
    const old: FixtureRow[] = [];
    for (let i = 0; i < 19; i++) { const d = `2026-08-${String(i + 1).padStart(2, "0")}T19:00:00Z`; old.push(ef(`a${i}`, "arsenal", "everton", 0, 0, d), ef(`c${i}`, "chelsea", "brentford", 0, 0, d)); }
    await repo.upsertFixtures(old);
    await runResults({ repo, providers: [new FootballData("t", fd("FINISHED", 0, 1))], now: NOW, season: "2026" });
    return { calls, factor: repo.triggers.get(ID2)!.motivation_home };
  };
  assert.deepEqual(await run(false), { calls: 1, factor: 1.15 });
  assert.deepEqual(await run(true), { calls: 1, factor: 1.15 });
});

test("Cup: co ham SQL thi dung refresh_knockout_ties (khong tinh tai cho); chua co ham thi tu tinh", async () => {
  const mk = (): MemoryRepo => { const r = new MemoryRepo(CLUBS); r.clock = NOW; return r; };
  const repo = mk(); repo.refreshAvailable = true;
  assert.equal(await repo.refreshKnockoutTies("2026"), true); assert.deepEqual(repo.refreshCalls, ["2026"]);
  assert.equal(await mk().refreshKnockoutTies("2026"), false);
});

test("Cup: hang 9-24 da play-off nen hang 24 la moc 'con suat'; het league phase thi 1.0 (play-off va knock-out dong luc nhu nhau)", () => {
  const t36 = (played: number) => Array.from({ length: 36 }, (_, i) => ({ teamId: `t${i + 1}`, played, points: 20 - Math.floor(i / 3), gf: 1, ga: 1, gd: 0, position: i + 1 }));   // hang 24 = 13 diem, hang 25 = 12 diem
  const lose25 = [{ homeId: "t25", awayId: "t30", gh: 0, ga: 1 }];
  assert.equal(motivationOf(t36(7), "t24", ZONES.C1, lose25).factor, 1.15);   // sat moc top 24, doi thu sat moc vua thua
  assert.equal(motivationOf(t36(7), "t24", ZONES.C1, []).factor, 1.0);        // khong ai thua
  assert.equal(motivationOf(t36(8), "t24", ZONES.C1, lose25).factor, 1.0);    // da du 8 tran: sang play-off, khong tinh
  assert.equal(motivationOf(t36(7), "t12", ZONES.C1, lose25).factor, 1.0);    // hang 12 cach moc top 8 va top 24 hon 3 diem
});
