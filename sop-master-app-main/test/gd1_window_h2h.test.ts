import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scanWindowUtc, windowDayUtc } from "../src/time.ts";
import { fillH2H, h2hKey, mergeH2H, recordResult, isSeeded } from "../src/pipeline/h2h.ts";
import { normalizeName } from "../src/clubMatch.ts";
import { MemoryRepo } from "./helpers.ts";

// lib.js chay trong trinh duyet; nap vao Node giong test/ui.test.ts
const mod: { exports: any } = { exports: {} };
new Function("module", "exports", readFileSync(new URL("../public/lib.js", import.meta.url), "utf-8"))(mod, mod.exports);
const S = mod.exports;
const iso = (ms: number) => new Date(ms).toISOString();

test("cua so quet = ca ngay UTC; GD1 luc 23:00Z quet ngay UTC ke tiep", () => {
  const w = scanWindowUtc(new Date("2026-12-14T02:50:00Z"));
  assert.equal(iso(w.fromMs), "2026-12-14T00:00:00.000Z");
  assert.equal(iso(w.toMs), "2026-12-15T00:00:00.000Z");
  assert.equal(iso(scanWindowUtc(new Date("2026-12-13T23:00:00Z")).fromMs), "2026-12-14T00:00:00.000Z");   // GD1 luc 06:00 VN
  assert.equal(iso(scanWindowUtc(new Date("2026-12-14T22:59:00Z")).fromMs), "2026-12-14T00:00:00.000Z");
  assert.equal(windowDayUtc(new Date("2026-12-14T19:00:00Z")), "20261214");
  assert.equal(windowDayUtc(new Date("2026-12-14T23:30:00Z")), "20261214", "ngay UTC chua qua thi chua doi");
  assert.equal(windowDayUtc(new Date("2026-12-15T00:00:00Z")), "20261215");
});

test("giao dien: 4 tran cua ngay 14/12 UTC (ke ca 00:30 va 03:00 sang 15/12 gio VN) luon hien; da xong van hien; het ngay UTC moi mat", () => {
  const rows = [
    { match_id: "a", kickoff_time_gmt7: "2026-12-14T12:00:00.000Z" },
    { match_id: "b", kickoff_time_gmt7: "2026-12-14T17:30:00.000Z" },   // 00:30 15/12 VN
    { match_id: "c", kickoff_time_gmt7: "2026-12-14T20:00:00.000Z" },   // 03:00 15/12 VN
    { match_id: "d", kickoff_time_gmt7: "2026-12-14T08:00:00.000Z" },   // 15:00 VN
  ];
  const ids = (t: string) => S.visibleMatches(rows, Date.parse(t)).map((m: { match_id: string }) => m.match_id);
  assert.deepEqual(ids("2026-12-14T02:00:00Z"), ["a", "b", "c", "d"]);   // truoc 04:00 VN van la ngay 14
  assert.deepEqual(ids("2026-12-14T09:00:00Z"), ["a", "b", "c", "d"]);   // d da da van hien
  assert.deepEqual(ids("2026-12-14T22:00:00Z"), ["a", "b", "c", "d"]);   // tat ca da xong van hien
  assert.deepEqual(ids("2026-12-15T00:00:00Z"), []);                      // qua 00:00 UTC moi mat
  assert.equal(S.windowDay(Date.parse("2026-12-14T21:30:00Z")), "2026-12-14");
  assert.equal(S.windowDay(Date.parse("2026-12-15T00:01:00Z")), "2026-12-15");
});

test("giao dien khong con nut ngay / dong mo ta GMT+7", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf-8");
  assert.ok(!/id="(prev|next|todaybtn|daynav)"/.test(html));
  for (const lang of ["en", "fr", "es", "de", "it", "vi"]) assert.equal(S.t(lang, "sub1"), "sub1");   // khoa sub1 da bo (t tra lai ten khoa)
  for (const k of ["sub2", "sub3"]) for (const lang of ["en", "vi"]) assert.ok(!S.t(lang, k).includes("GMT+7"));
});

test("alias: Stade Rennais FC 1901 ghep duoc Rennes", () => {
  assert.deepEqual(normalizeName("Stade Rennais FC 1901"), normalizeName("Stade Rennais"));
});

const item = (date: string, home: string, away: string, score: string) => ({ date, home, away, score, competition: "Ligue 1" });
test("H2H: khoa cap khong phan biet san, moi tran ghi dung doi nha / doi khach, toi da 5, moi nhat truoc", () => {
  assert.equal(h2hKey("20261213_LIGUE_1_rennes_monaco"), h2hKey("20270301_LIGUE_1_monaco_rennes"));
  const m = mergeH2H([item("2026-01-01", "rennes", "monaco", "1-0")], [item("2026-04-01", "monaco", "rennes", "2-2"), item("2026-01-01", "x", "y", "9-9")]);
  assert.deepEqual(m.map((x) => [x.date, x.home]), [["2026-04-01", "monaco"], ["2026-01-01", "rennes"]]);   // doi san van giu dung chu nha; trung ngay thi giu ban dau
  assert.equal(mergeH2H(Array.from({ length: 8 }, (_, i) => item(`2025-0${i + 1}-01`, "a", "b", "0-0"))).length, 5);
});

test("H2H: lan dau goi nguon dung mot lan roi luu; lan sau doc CSDL, khong goi nguon; GD4b cong ket qua moi", async () => {
  const repo = new MemoryRepo();
  let calls = 0;
  const src = { quota: () => ({ remaining: 900, used: 0 }),
    fixturesOnDate: async () => [{ provider: "sportapi" as const, providerFixtureId: "1", leagueCode: "LIGUE_1" as const, season: "2026", kickoffUtc: "2026-12-13T15:00:00Z", status: "NS" as const, homeName: "Rennes", awayName: "AS Monaco", goalsHome: null, goalsAway: null }],
    teamIdsFor: async () => new Map([["1", { home: 7, away: 8 }]]),
    headToHead: async () => { calls++; return [item("2026-03-01", "AS Monaco", "Rennes", "1-1"), item("2025-10-01", "Rennes", "AS Monaco", "2-0")]; } };
  const mk = () => [{ match_id: "20261213_LIGUE_1_rennes_monaco", league_code: "LIGUE_1", kickoff_time_gmt7: "2026-12-13T15:00:00.000Z", home_team: "Rennes", away_team: "AS Monaco" }] as Record<string, unknown>[];
  const r1 = mk(); const rep1 = await fillH2H(r1, src, "2026", repo);
  assert.deepEqual([rep1.fromApi, rep1.fromDb, calls], [1, 0, 1]);
  assert.equal((r1[0].h2h_history as unknown[]).length, 2);
  assert.ok(isSeeded(await repo.getH2H("monaco|rennes")));
  const r2 = mk(); const rep2 = await fillH2H(r2, src, "2026", repo);   // ngay hom sau gap lai cap do (da dao san)
  assert.deepEqual([rep2.fromApi, rep2.fromDb, calls], [0, 1, 1]);
  await recordResult(repo, { match_id: "20261213_LIGUE_1_rennes_monaco", kickoff_time_gmt7: "2026-12-13T15:00:00.000Z", home_team: "Rennes", away_team: "AS Monaco", league_name: "Ligue 1" } as never, 3, 1);
  const rec = await repo.getH2H("monaco|rennes");
  assert.deepEqual([rec!.items.length, rec!.items[0].date, rec!.items[0].home, rec!.items[0].away, rec!.items[0].score], [3, "2026-12-13", "Rennes", "AS Monaco", "3-1"]);
  // cap chua seed (chi co ket qua GD4b) thi van duoc goi nguon mot lan de lay du 5 tran
  const repo3 = new MemoryRepo(); await recordResult(repo3, { match_id: "20261213_LIGUE_1_rennes_monaco", kickoff_time_gmt7: "2026-12-13T15:00:00.000Z", home_team: "Rennes", away_team: "AS Monaco", league_name: "Ligue 1" } as never, 0, 0);
  assert.equal(isSeeded(await repo3.getH2H("monaco|rennes")), false);
});
