// Noi keo goc (kqbd.mobi) vao GD2: ghi snapshot T3H/T2H, cot goc cua match_side_markets (doi dau chap), bien dong, va khong lam hong khi nguon loi.
import test from "node:test";
import assert from "node:assert/strict";
import { parseKqbdText } from "../extra/kqbdCorners.ts";
import { cornerMovement, runCardMovement, runSideMarkets, sideRowFromLines } from "../src/pipeline/sideMarkets.ts";
import type { SideDb } from "../src/pipeline/sideMarkets.ts";

const FIX = "Ngoại Hạng Anh 19/12 19:30 Brentford Newcastle United 0.5 0.96 0.94 3 0.91 u 0.94 1.95 3.55 3.60 0/0.5 1.01 0.87 1/1.5 0.98 u 0.83 2.41 2.38 3.8 Kèo góc Kèo góc Tài xỉu góc 1 0.86 0.96 10 0.88 u 0.92 La Liga 20/12 00:30 Osasuna Villarreal 0.98 0/0.5 0.92 2.5/3 0.93 u 0.93 3.15 3.65 2.19 0 1.17 0.73 1 0.72 u 1.19 3.75 2.2 2.78 Kèo góc Kèo góc Tài xỉu góc 0.88 0.5 0.94 10 0.93 u 0.87 Cập nhật: 19/12/2026 07:15:06";
const page = async () => ({ rows: parseKqbdText(FIX), fetchedChars: 9999 });
const MID = "20261219_EPL_brentford_newcastle-united";
const base = { match_id: MID, kickoff_time_gmt7: "2026-12-19T12:30:00+00:00", league_code: "EPL", home_team: "Brentford", away_team: "Newcastle United" };
const repo = (rows: unknown[]) => ({ baselinesSince: async () => rows, loadClubs: async () => [{ club_id: "brentford", club_name: "Brentford" }, { club_id: "newcastle-united", club_name: "Newcastle United" }], loadAliases: async () => ({}) }) as never;

function fakeDb(t3h: unknown[] = [], mv: unknown[] = []) {
  const log = { side: [] as Record<string, unknown>[], snaps: [] as Record<string, unknown>[] };
  const db: SideDb = { upsertSide: async (r) => { log.side.push(r); }, upsertExtraSnapshots: async (r) => { log.snaps.push(...r); }, snapshotsFor: async () => t3h as never, movementOf: async () => mv as never };
  return { db, log };
}

test("cot goc: chap doi dau cho giao dien (engine am = nha chap -> giao dien duong), gia thap phan, Tai/Xiu giu nguyen", () => {
  const r = parseKqbdText(FIX);
  const b = sideRowFromLines("m", r[0].corners)!;
  assert.deepEqual([b.corner_handicap_line, b.corner_odds_home, b.corner_odds_away, b.corner_ou_line, b.corner_odds_over, b.corner_odds_under], [1, 1.86, 1.96, 10, 1.88, 1.92]);
  const o = sideRowFromLines("m", r[1].corners)!;
  assert.equal(o.corner_handicap_line, -0.5, "khach chap 0.5 -> am tren giao dien");
  assert.equal(sideRowFromLines("m", []), null);
});

test("T-3h: ghi snapshot T3H + cot goc; lan dau lay lam gia mo", async () => {
  const { db, log } = fakeDb();
  const rep = await runSideMarkets({ repo: repo([base]), db, now: new Date("2026-12-19T09:30:00Z"), fetchRows: page });
  assert.deepEqual([rep.matched, rep.written, rep.snapshots, rep.error], [1, 1, 2, null]);
  assert.ok(log.snaps.every((s) => (s.stage === "T3H" || s.stage === "G1") && s.kind === "CORNER" && s.match_id === MID));
  assert.equal(log.side[0].corner_handicap_line, 1); assert.ok((log.side[0].odds_movement as { open: number; now: number }[]).every((m) => m.open === m.now), "lan dau: gia mo = gia hien tai");
});

test("T-2h: snapshot T2H, bien dong goc so voi T3H, giu nguyen muc 'full' da co", async () => {
  const open = [{ match_id: MID, stage: "T3H", captured_at: "x", kind: "CORNER", market: "OU", line: 10, price_a: 1.95, price_b: 1.85, bookmaker: "kqbd.mobi" }];
  const { db, log } = fakeDb(open, [{ group: "full", label: "AH home", open: 1.9, now: 1.95 }]);
  const rep = await runSideMarkets({ repo: repo([base]), db, now: new Date("2026-12-19T10:30:00Z"), fetchRows: page });
  assert.deepEqual([rep.written, rep.snapshots], [1, 2]);
  assert.ok(log.snaps.every((s) => s.stage === "T2H"));
  const mv = log.side[0].odds_movement as { group: string; label: string; open: number; now: number }[];
  assert.ok(mv.some((m) => m.group === "full") && mv.some((m) => m.group === "corner" && m.label === "Over" && m.open === 1.95 && m.now === 1.88));
  assert.equal(mv.filter((m) => m.group === "corner").length, 2, "chi dong Tai/Xiu co o moc mo; chap khong co moc mo thi bo");
});

test("ngoai moc T-3h/T-2h: cap nhat cot goc, chi luu moc goc G1", async () => {
  const { db, log } = fakeDb();
  const rep = await runSideMarkets({ repo: repo([base]), db, now: new Date("2026-12-19T06:00:00Z"), fetchRows: page });
  assert.deepEqual([rep.written, rep.snapshots], [1, 0]);
  assert.ok(log.snaps.length > 0 && JSON.stringify(log.snaps).includes("G1") && !JSON.stringify(log.snaps).includes("T3H"));
});

test("nguon loi / khong co tran / tran khong ghep duoc: khong nem loi, khong ghi, ghi ly do", async () => {
  const a = fakeDb();
  const r1 = await runSideMarkets({ repo: repo([base]), db: a.db, now: new Date("2026-12-19T09:30:00Z"), fetchRows: async () => { throw new Error("kqbd.mobi HTTP 403"); } });
  assert.equal(r1.error, "kqbd.mobi HTTP 403"); assert.equal(a.log.side.length, 0);
  let fetched = 0;
  const r2 = await runSideMarkets({ repo: repo([]), db: a.db, now: new Date("2026-12-19T09:30:00Z"), fetchRows: async () => { fetched++; return page(); } });
  assert.deepEqual([r2.considered, fetched], [0, 0]);
  const r3 = await runSideMarkets({ repo: repo([{ ...base, match_id: "20261219_EPL_arsenal_chelsea", home_team: "Arsenal", away_team: "Chelsea" }]), db: a.db, now: new Date("2026-12-19T09:30:00Z"), fetchRows: page });
  assert.equal(r3.written, 0); assert.match(r3.skipped[0].reason, /khong tim thay tran/);
});

test("bien dong: doi dong van so, ghi kem dong mo", () => {
  const o = [{ kind: "CORNER", market: "OU", line: 9.5, a: 1.9, b: 1.9, bookmaker: "k" }] as never;
  const n = [{ kind: "CORNER", market: "OU", line: 10, a: 1.8, b: 2, bookmaker: "k" }] as never;
  assert.deepEqual(cornerMovement(o, n)[0], { group: "corner", label: "Over", open: 1.9, now: 1.8, openLine: 9.5 });
});

test("the: T-30p lay gia moi, giu gia GD1 lam gia mo, moi moc goi API mot lan", async () => {
  const snaps: Record<string, unknown>[] = [], side: Record<string, unknown>[] = [];
  const db: SideDb = { upsertSide: async (r) => { side.push(r); }, upsertExtraSnapshots: async (r) => { snaps.push(...r); },
    snapshotsFor: async (_m, st) => snaps.filter((x) => x.stage === st) as never, movementOf: async () => (side.at(-1)?.odds_movement ?? []) as never,
    cardLines: async () => [{ kind: "CARD", market: "OU", line: 4.5, a: 1.9, b: 1.9, bookmaker: "CARD" }] };
  let calls = 0;
  const d = { repo: repo([base]), db, now: new Date("2026-12-19T12:05:00Z"), fetchCards: async () => { calls++; return { main: { line: 5, a: 1.8, b: 2 } }; } };
  assert.equal((await runCardMovement(d)).written, 1);
  await runCardMovement(d);
  assert.equal(calls, 1);
  assert.deepEqual(snaps.map((s) => [s.stage, s.line]), [["G1", 4.5], ["T30M", 5]]);
  assert.equal(side.at(-1)!.card_ou_line, 5);
  assert.deepEqual((side.at(-1)!.odds_movement as { group: string }[]).find((m) => m.group === "card"), { group: "card", label: "Over", open: 1.9, now: 1.8, openLine: 4.5 });
});
