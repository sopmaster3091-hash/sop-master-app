import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scanWindowVn } from "../src/time.ts";
import { runBaseline, PARTIAL_STATUS } from "../src/pipeline/baseline.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { h2hFor, h2hKey, mergeH2H, recordResult } from "../src/pipeline/h2h.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";
import { normalizeH2H } from "../src/providers/apiFootball.ts";
import { assignTiers } from "../engine/tiers.ts";

// lib.js chay trong trinh duyet; nap vao Node giong test/ui.test.ts
const mod: { exports: any } = { exports: {} };
new Function("module", "exports", readFileSync(new URL("../public/lib.js", import.meta.url), "utf-8"))(mod, mod.exports);
const S = mod.exports;
const iso = (ms: number) => new Date(ms).toISOString();

test("cua so quet theo gio VN: 16:30 hom nay den 04:00 hom sau (09:30Z den 21:00Z)", () => {
  const w = scanWindowVn(new Date("2026-12-12T02:50:00Z")); // 09:50 sang 12/12 gio VN
  assert.equal(iso(w.fromMs), "2026-12-12T09:30:00.000Z");
  assert.equal(iso(w.toMs), "2026-12-12T21:00:00.000Z");
  // GD1 chay luc 06:00 VN (23:00Z hom truoc) cung ra cua so cua ngay do
  assert.equal(iso(scanWindowVn(new Date("2026-12-11T23:00:00Z")).fromMs), "2026-12-12T09:30:00.000Z");
  // 02:00 sang VN van thuoc cua so cua ngay hom truoc
  assert.equal(iso(scanWindowVn(new Date("2026-12-11T19:00:00Z")).fromMs), "2026-12-11T09:30:00.000Z");
  // dung 04:00 sang VN thi sang cua so moi
  assert.equal(iso(scanWindowVn(new Date("2026-12-11T21:00:00Z")).fromMs), "2026-12-12T09:30:00.000Z");
});

test("giao dien: an tran da da va tran ngoai cua so; ngay tai du lieu = ngay UTC cua cua so", () => {
  const now = Date.parse("2026-12-12T02:50:00Z");
  const rows = [
    { match_id: "a", kickoff_time_gmt7: "2026-12-11T19:30:00.000Z" },  // 02:30 sang 12/12 gio VN: da da, an
    { match_id: "b", kickoff_time_gmt7: "2026-12-12T12:30:00.000Z" },  // 19:30 VN hom nay: hien
    { match_id: "c", kickoff_time_gmt7: "2026-12-12T20:00:00.000Z" },  // 03:00 sang mai VN: hien
    { match_id: "d", kickoff_time_gmt7: "2026-12-12T22:00:00.000Z" },  // 05:00 sang mai VN: ngoai cua so
    { match_id: "e", kickoff_time_gmt7: "2026-12-12T02:00:00.000Z" },  // da da luc 09:00 VN
  ];
  assert.deepEqual(S.visibleMatches(rows, now).map((m: { match_id: string }) => m.match_id), ["b", "c"]);
  assert.equal(S.windowDay(now), "2026-12-12");
  // sau khi tran b bat dau thi b tu an
  assert.deepEqual(S.visibleMatches(rows, Date.parse("2026-12-12T12:31:00Z")).map((m: { match_id: string }) => m.match_id), ["c"]);
});

test("H2H: chi tran da ket thuc, moi nhat truoc, toi da 5", () => {
  const raw = (d: string, st: string, h: number | null, a: number | null) => ({ fixture: { date: d, status: { short: st } }, league: { name: "Bundesliga" }, teams: { home: { name: "A" }, away: { name: "B" } }, goals: { home: h, away: a } });
  const items = normalizeH2H([raw("2024-01-01T15:00:00+00:00", "FT", 1, 0), raw("2025-03-01T15:00:00+00:00", "AET", 2, 2), raw("2023-02-01T15:00:00+00:00", "FT", 0, 3),
    raw("2026-01-01T15:00:00+00:00", "NS", null, null), raw("2022-05-01T15:00:00+00:00", "FT", 4, 1), raw("2021-05-01T15:00:00+00:00", "PEN", 1, 1), raw("2020-05-01T15:00:00+00:00", "FT", 0, 0)], 5);
  assert.equal(items.length, 5);
  assert.deepEqual(items[0], { date: "2025-03-01", home: "A", away: "B", score: "2-2", competition: "Bundesliga" });
  assert.ok(items.every((x, i) => i === 0 || items[i - 1].date >= x.date));
});

test("xG tinh tu it tran (tham khao) cung khong duoc dung cho Tang 1", () => {
  const cand = { market: "1X2", selection: "HOME", line: null, odds: 2.2, pModel: 0.55, pMarket: 0.45, pFinal: 0.5, edge: 0.1, backs: "HOME" } as never;
  const ctx = (xgSource: string | null) => ({ lineupVerified: true, xgSource, excludeBacks: [], demoteBacks: [], smartMoney: null,
    stakes: { t1: 3, t2: 2, t3: 1, t4: 1, halted: false, tier3Strict: false } }) as never;
  assert.ok(assignTiers([cand], ctx(null)).tier1, "xG that: duoc Tang 1");
  assert.equal(assignTiers([cand], ctx("goals_based")).tier1, null);
  assert.equal(assignTiers([cand], ctx("goals_based_partial")).tier1, null);
});

const item = (date: string, score = "1-0") => ({ date, home: "Hamburger SV", away: "Schalke 04", score, competition: "Bundesliga" });
const five = ["2025-03-01", "2024-09-01", "2023-12-01", "2022-10-01", "2021-05-01"].map((d) => item(d));

test("H2H: khoa cap khong phan biet san nha hay san khach", () => {
  assert.equal(h2hKey("20261212_BUNDESLIGA_hamburger-sv_schalke-04"), h2hKey("20260301_BUNDESLIGA_schalke-04_hamburger-sv"));
  assert.equal(h2hKey("20261212_C1_real-madrid_manchester-city"), "manchester-city|real-madrid");
});

test("H2H: lan dau goi nguon dung mot lan, cac lan sau doc CSDL khong goi lai", async () => {
  const repo = new MemoryRepo(CLUBS); let calls = 0;
  const api = async () => { calls++; return five; };
  const a = await h2hFor(repo, "hamburger-sv|schalke-04", api);
  assert.deepEqual([a.items.length, a.fromApi, a.fromDb, calls], [5, true, false, 1]);
  const b = await h2hFor(repo, "hamburger-sv|schalke-04", api);
  assert.deepEqual([b.items.length, b.fromApi, b.fromDb, calls], [5, false, true, 1]);
});

test("H2H: GD4b cong ket qua moi vao CSDL, tran cu nhat roi ra, khong nhan doi khi chay lai", async () => {
  const repo = new MemoryRepo(CLUBS);
  await h2hFor(repo, "hamburger-sv|schalke-04", async () => five);
  const b = { match_id: "20261212_BUNDESLIGA_hamburger-sv_schalke-04", kickoff_time_gmt7: "2026-12-12T19:30:00.000Z", league_code: "BUNDESLIGA", league_name: "Bundesliga", home_team: "Hamburger SV", away_team: "Schalke 04" };
  await recordResult(repo, b, 3, 1);
  await recordResult(repo, b, 3, 1);
  const rec = repo.h2h.get("hamburger-sv|schalke-04")!;
  assert.equal(rec.items.length, 5);
  assert.deepEqual([rec.items[0].date, rec.items[0].score], ["2026-12-12", "3-1"]);
  assert.ok(!rec.items.some((x) => x.date === "2021-05-01"), "tran cu nhat roi ra");
  assert.equal(rec.source, "api+results");
});

test("H2H: cap moi chi co ket qua tu GD4b van phai lay nguon mot lan de du 5 tran", async () => {
  const repo = new MemoryRepo(CLUBS); let calls = 0;
  const b = { match_id: "20261212_BUNDESLIGA_hamburger-sv_schalke-04", kickoff_time_gmt7: "2026-12-12T19:30:00.000Z", league_code: "BUNDESLIGA", home_team: "Hamburger SV", away_team: "Schalke 04" };
  await recordResult(repo, b, 2, 0);
  assert.equal(repo.h2h.get("hamburger-sv|schalke-04")!.source, "results");
  const r = await h2hFor(repo, "hamburger-sv|schalke-04", async () => { calls++; return five.slice(0, 4); });
  assert.deepEqual([r.items.length, calls, r.items[0].score], [5, 1, "2-0"]);
  assert.equal(mergeH2H(r.items, five).length, 5);
});

test("GD1: chua du so tran thi van tinh bang cong thuc voi so tran dang co va danh dau tham khao", async () => {
  const repo = new MemoryRepo(CLUBS);
  const raw = epLeagueRaw();
  // chi giu 2 tran da da cua Arsenal va 2 tran cua Everton (moi doi 2 tran, it hon 6 tran cua cong thuc day du)
  const of = (name: string) => raw.filter((m) => m.homeTeam.name.startsWith(name) || m.awayTeam.name.startsWith(name)).slice(0, 2);
  const few = [...new Map([...of("Arsenal"), ...of("Everton")].map((m) => [m.id, m])).values()];
  const up = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
  const fd = new FootballData("t", async (input) => new Response(JSON.stringify({ matches: /competitions\/PL\//.test(String(input)) ? [...few, ...up] : [] }), { status: 200 }));
  const rep = await runBaseline({ repo, providers: [fd], now: new Date("2026-12-05T23:00:00Z"), leagues: ["EPL"], season: "2026" });
  const row = repo.baselines.get("20261206_EPL_arsenal_everton")!;
  assert.equal(row.xg_source, "goals_based_partial");
  assert.equal(row.data_status, PARTIAL_STATUS);
  assert.ok(Number(row.xg_home_baseline) > 0 && Number(row.xg_away_baseline) > 0);
  assert.equal(Number(row.poisson_home_win_prob) + Number(row.poisson_draw_prob) + Number(row.poisson_away_win_prob), 100);
  assert.equal(rep.withPartialXg, 1);
});
