import { test } from "node:test";
import assert from "node:assert/strict";
import { countMatrix, countPmf, cornerCardCandidates, expectedCorners, expectedCardSplit, extraCandidates } from "./cornersCards.ts";
import { assignTiers, tierStakes } from "../engine/index.ts";
import { devigProportional } from "../engine/devig.ts";
import { asianTotalOver, winEquivalent } from "../engine/poisson.ts";

const sum = (m: number[][]) => m.flat().reduce((s, x) => s + x, 0);

test("ma tran dem: tong = 1; Poisson va binomial am cung trung binh, binomial am duoi dai hon", () => {
  const p = countMatrix(5.5, 4.5), nb = countMatrix(5.5, 4.5, 8);
  assert.ok(Math.abs(sum(p) - 1) < 1e-12); assert.ok(Math.abs(sum(nb) - 1) < 1e-12);
  const mean = (m: number[][]) => m.reduce((s, row, h) => s + row.reduce((t, x, a) => t + x * (h + a), 0), 0);
  assert.ok(Math.abs(mean(p) - 10) < 1e-3); assert.ok(Math.abs(mean(nb) - 10) < 1e-2);
  const tail = (m: number[][]) => m.reduce((s, row, h) => s + row.reduce((t, x, a) => t + (h + a >= 16 ? x : 0), 0), 0);
  assert.ok(tail(nb) > tail(p));
  const pm = countPmf(3, Infinity, 40); assert.ok(Math.abs(pm.reduce((s, x) => s + x, 0) - 1) < 1e-12);
});

test("Tai goc: dong cao hon thi xac suat Tai thap hon; dong 1/4 la trung binh hai dong ke", () => {
  const m = countMatrix(5.5, 4.5);
  const o = (l: number) => winEquivalent(asianTotalOver(m, l));
  assert.ok(o(8.5) > o(9.5) && o(9.5) > o(10.5) && o(10.5) > o(11.5));
  assert.ok(Math.abs(o(9.75) - (o(9.5) + o(10)) / 2) < 1e-12);
});

test("Edge = 0 khi mo hinh trung thi truong; Edge duong khi mo hinh cao hon thi truong; cung cong thuc 30/70", () => {
  // thi truong cho 10 goc, Tai/Xiu 9.5 can bang: mo hinh cung 10 goc -> p_tai ~ p_thi_truong => edge nho
  const same = extraCandidates("CORNER", { mu: { home: 5.5, away: 4.5 }, ou: { line: 9.5, over: 1.95, under: 1.95 } });
  assert.equal(same.length, 2);
  const over = same[0]!; assert.equal(over.market, "CORNER_OU");
  assert.ok(Math.abs(over.edge - 0.3 * (over.pModel - over.pMarket)) < 1e-12);
  const hi = extraCandidates("CORNER", { mu: { home: 7, away: 5.5 }, ou: { line: 9.5, over: 1.95, under: 1.95 } });
  assert.ok(hi[0]!.edge > 0.02, "mo hinh nhieu goc hon thi truong -> Tai co Edge duong");
  assert.ok(hi[1]!.edge < 0, "Xiu co Edge am");
});

test("Chap goc va chap the: hai cua nha/khach bu nhau, pMarket de-vig cong lai = 1", () => {
  const c = extraCandidates("CARD", { mu: { home: 2.2, away: 1.8 }, ah: { line: -0.5, home: 1.9, away: 1.95 } });
  assert.equal(c[0]!.market, "CARD_AH"); assert.equal(c[0]!.backs, "home"); assert.equal(c[1]!.backs, "away");
  assert.ok(Math.abs(c[0]!.pMarket + c[1]!.pMarket - 1) < 1e-12);
  assert.ok(Math.abs(c[0]!.pModel + c[1]!.pModel - 1) < 1e-12);
  const [h, a] = devigProportional([1.9, 1.95]); assert.ok(Math.abs(c[0]!.pMarket - h) < 1e-12 && Math.abs(c[1]!.pMarket - a) < 1e-12);
});

test("ky vong dau vao: goc theo trung binh thuong/bi thuong; the tai dung expectedCards (he so 0.85-1.15)", () => {
  assert.deepEqual(expectedCorners({ homeFor: 6, homeAgainst: 4, awayFor: 5, awayAgainst: 4 }), { home: 5, away: 4.5 });
  const c = expectedCardSplit({ yellowRefAvg: 4, redRefAvg: 0.2, totalFouls: 30, leagueAvgTotalFouls: 24 });
  assert.ok(Math.abs(c.total - 4.2 * 1.15) < 1e-12); assert.ok(Math.abs(c.home + c.away - c.total) < 1e-12);
});

test("tuong thich assignTiers: ma keo, san odds Tang 1 (1.85) va Tang 2 (1.75) ap cho goc/the nhu keo thuong", () => {
  const cands = cornerCardCandidates({
    corners: { mu: { home: 7.5, away: 6 }, ou: { line: 9.5, over: 1.95, under: 1.9 } },
    cards: { mu: { home: 3.2, away: 3.0 }, ou: { line: 4.5, over: 1.78, under: 2.05 } },
  });
  const ctx = { lineupVerified: true, xgSource: "xg_real", excludeBacks: [], demoteBacks: [], smartMoney: null, stakes: tierStakes(0) } as const;
  const r = assignTiers(cands as never, ctx);
  assert.equal(r.tier1?.market_code, "CORNER_OU_OVER_9.5");
  assert.ok((r.tier1?.odds ?? 0) >= 1.85);
  const low = assignTiers(extraCandidates("CARD", { mu: { home: 4, away: 4 }, ou: { line: 4.5, over: 1.3, under: 3.4 } }) as never, ctx);
  assert.equal(low.tier1, null); assert.equal(low.tier2, null, "gia 1.30 < 1.75 bi loai");
});

test("tiltCornersByGoals: tran chu nha ap dao -> goc nha > goc khach, TONG goc khong doi; thieu lambda -> giu nguyen", async () => {
  const { tiltCornersByGoals } = await import("./cornersCards.ts");
  const mu = { home: 5.4, away: 5.25 };
  const t = tiltCornersByGoals(mu, { home: 2.1, away: 0.73 });
  assert.ok(t.home - t.away > 1.5 && t.home - t.away < 2.5, `chenh ${t.home - t.away}`);
  assert.ok(Math.abs(t.home + t.away - 10.65) < 1e-9);
  assert.deepEqual(tiltCornersByGoals(mu, { home: 1.3, away: 1.3 }), { home: 5.4 * 10.65 / 10.65, away: 5.25 });   // hai doi ngang nhau -> khong nghieng
  assert.deepEqual(tiltCornersByGoals(mu, { home: NaN, away: 1 }), mu);
  assert.deepEqual(tiltCornersByGoals(mu, { home: 0, away: 1 }), mu);
});

test("hoi quy Rayo-Malaga: sau khi nghieng, chap goc khach +2.5 @1.85 KHONG con Edge ao >= 3%", async () => {
  const { tiltCornersByGoals } = await import("./cornersCards.ts");
  const { candidatesFromLines } = await import("./tracking.ts");
  const lines = [{ kind: "CORNER", market: "AH", line: -2.5, a: 1.95, b: 1.85, bookmaker: "kqbd.mobi" }] as never;
  const before = candidatesFromLines({ corners: { home: 5.4, away: 5.25 } }, lines, 0.3);
  const after = candidatesFromLines({ corners: tiltCornersByGoals({ home: 5.4, away: 5.25 }, { home: 2.1, away: 0.73 }) }, lines);
  const awayBefore = before.find((c) => c.selection === "AWAY"), awayAfter = after.find((c) => c.selection === "AWAY");
  assert.ok(awayBefore && awayBefore.edge > 0.06, `truoc khi sua edge ao ${awayBefore?.edge}`);
  assert.ok(!awayAfter || awayAfter.edge < 0.03, `edge sau nghieng ${awayAfter?.edge}`);
});
