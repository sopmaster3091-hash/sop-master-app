import { test } from "node:test";
import assert from "node:assert/strict";
import { ingestXg, validRows, xgRowsFromMatch } from "../src/pipeline/xgIngest.ts";
import type { MatchXg, XgHistoryRow, XgMatchRef } from "../src/pipeline/xgIngest.ts";
import { combine, lastXg, xgSetPiece } from "../src/pipeline/strength.ts";
import type { XgGame } from "../src/pipeline/strength.ts";
import { spEdge } from "../engine/index.ts";

const ref = (i: number, home = "Arsenal", away = "Everton"): XgMatchRef => ({ matchId: 1000 + i, date: `2026-11-${String(i + 1).padStart(2, "0")}`, home, away });
const det = (hx: number, ax: number, hs: number, as: number): MatchXg => ({ homeXg: hx, awayXg: ax, homeSpXg: hs, awaySpXg: as });

test("Mot tran -> 2 dong: xGA cua doi nay la xG cua doi kia, SP_xGA la SP_xG cua doi kia", () => {
  const [h, a] = xgRowsFromMatch(ref(0), det(2.1, 0.8, 0.5, 0.2));
  assert.deepEqual(h, { team: "Arsenal", match_date: "2026-11-01", opponent: "Everton", xg: 2.1, xga: 0.8, sp_xg: 0.5, sp_xga: 0.2 });
  assert.deepEqual(a, { team: "Everton", match_date: "2026-11-01", opponent: "Arsenal", xg: 0.8, xga: 2.1, sp_xg: 0.2, sp_xga: 0.5 });
});

test("D1: khong ghi so gia - xG 0/0 bo ca tran; SP 0/0 ghi null; so ngoai [0,10] hoac ngay/ten sai bo", () => {
  assert.deepEqual(xgRowsFromMatch(ref(0), det(0, 0, 0.3, 0.1)), []);
  const r = xgRowsFromMatch(ref(0), det(1.4, 1.0, 0, 0));
  assert.deepEqual([r[0].sp_xg, r[0].sp_xga, r[1].sp_xg, r[1].sp_xga], [null, null, null, null]);
  assert.equal(r[0].xg, 1.4);
  assert.deepEqual(xgRowsFromMatch(ref(0), det(11, 1, 0.1, 0.1)), []);
  assert.deepEqual(xgRowsFromMatch({ ...ref(0), date: "12/11/2026" }, det(1, 1, 0.1, 0.1)), []);
  assert.deepEqual(xgRowsFromMatch({ ...ref(0), away: " " }, det(1, 1, 0.1, 0.1)), []);
});

test("validRows: dong hop le giu nguyen, sp lech (mot null mot co) / team = opponent / ngay sai bi tu choi", () => {
  const good: XgHistoryRow = { team: "A", match_date: "2026-11-01", opponent: "B", xg: 1, xga: 2, sp_xg: 0.1, sp_xga: 0.2 };
  const { ok, bad } = validRows([good, { ...good, sp_xga: null }, { ...good, opponent: "A" }, { ...good, match_date: "1/11" }, { ...good, sp_xg: null, sp_xga: null }, null]);
  assert.equal(ok.length, 2);
  assert.equal(bad, 4);
});

function fakeRepo() { const calls: Record<string, unknown>[][] = []; return { calls, upsertXgHistory: async (rows: Record<string, unknown>[]) => { calls.push(rows); } }; }

test("ingestXg: ghi theo lo, tran thieu du lieu ghi vao skipped, khong chet", async () => {
  const repo = fakeRepo();
  const matches = [ref(0), ref(1), ref(2)];
  const rep = await ingestXg(repo, matches, async (id) => (id === 1001 ? det(0, 0, 0, 0) : det(1.5, 1.1, 0.4, 0.2)), { sleep: async () => {}, batch: 3 });
  assert.equal(rep.fetched, 2);
  assert.equal(rep.rowsWritten, 4);
  assert.equal(rep.skipped.length, 1);
  assert.equal(rep.stoppedEarly, null);
  assert.deepEqual(repo.calls.map((c) => c.length), [3, 1]);
});

test("ingestXg: bi chan lien tiep thi dung han, phan da lay van duoc ghi", async () => {
  const repo = fakeRepo();
  const matches = Array.from({ length: 12 }, (_, i) => ref(i));
  let n = 0;
  const rep = await ingestXg(repo, matches, async () => (++n <= 2 ? det(1.2, 0.9, 0.3, 0.2) : null), { sleep: async () => {}, maxConsecutiveFailures: 3 });
  assert.equal(rep.fetched, 2);
  assert.equal(rep.rowsWritten, 4);
  assert.match(rep.stoppedEarly ?? "", /chan/);
  assert.equal(n, 5);   // 2 tran duoc + 3 lan loi roi dung, khong goi tiep 7 tran con lai
});

test("Chay lai cung du lieu khong nhan doi (khoa team+match_date): hai lan ingest cho cung tap dong", async () => {
  const r1 = fakeRepo(), r2 = fakeRepo();
  const f = async () => det(1.3, 0.7, 0.35, 0.15);
  await ingestXg(r1, [ref(3)], f, { sleep: async () => {} });
  await ingestXg(r2, [ref(3)], f, { sleep: async () => {} });
  assert.deepEqual(r1.calls, r2.calls);
  assert.deepEqual(new Set(r1.calls[0].map((x) => `${x.team}|${x.match_date}`)).size, 2);
});

test("Dong ghi vao co dung CT5: du 6+ tran moi doi -> xgSetPiece co so, SP_Edge ra va lambda doi", async () => {
  const repo = fakeRepo();
  const ms: XgMatchRef[] = [];
  for (let i = 0; i < 8; i++) ms.push(i % 2 ? ref(i, "Arsenal", "Everton") : ref(i, "Everton", "Arsenal"));
  await ingestXg(repo, ms, async (id) => det(1.2 + (Number(id) % 3) * 0.1, 1.0, 0.45, 0.15), { sleep: async () => {} });
  const rows = repo.calls.flat() as unknown as XgHistoryRow[];
  assert.equal(rows.length, 16);
  const games = (team: string): XgGame[] => rows.filter((r) => r.team === team).map((r) => ({ teamId: team, oppId: r.opponent, date: r.match_date, xg: r.xg, xga: r.xga, spXg: r.sp_xg, spXga: r.sp_xga }));
  const ko = "2026-12-20T15:00:00Z";
  const a = xgSetPiece(lastXg(games("Arsenal"), "Arsenal", ko)), e = xgSetPiece(lastXg(games("Everton"), "Everton", ko));
  assert.ok(a && e, "du lieu da ghi phai du de CT5 chay");
  const edge = spEdge(a!, e!);
  assert.ok(Number.isFinite(edge));
  const st = { attack: 1.4, defence: 1.2, n: 8 }, ls = { avgGoals: 1.4, homeAvg: 1.5, awayAvg: 1.3, matches: 100 };
  const base = combine(st, st, ls, {});
  const withSp = combine(st, st, ls, { spEdge: 1.0 });   // edge duong ep: lambda nha tang, khach giam
  assert.ok(withSp.lambdaHome > base.lambdaHome && withSp.lambdaAway < base.lambdaAway);
});
