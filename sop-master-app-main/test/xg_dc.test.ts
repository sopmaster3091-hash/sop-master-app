import { test } from "node:test";
import assert from "node:assert/strict";
import { DC_RHO, outcome1x2, scoreMatrix, xgWeighted } from "../engine/index.ts";

test("xgWeighted: tran le khong bi nang qua (6 tran, tran thu 6 = 3)", () => {
  const v = xgWeighted([1, 1, 1, 1, 1, 3]);
  assert.ok(Math.abs(v - (0.5 + 0.06 * 3) / 0.56) < 1e-9);
  assert.ok(v < 1.25);
});

test("xgWeighted: chi lay toi da 10 tran, tran thu 11 tro di bi bo", () => {
  const ten = Array(10).fill(1);
  assert.equal(xgWeighted([...ten, 99, 99]), xgWeighted(ten));
});

test("xgWeighted: du 10 tran, 5 tran moi 0.10 va 5 tran cu 0.06", () => {
  const v = xgWeighted([2, 2, 2, 2, 2, 1, 1, 1, 1, 1]);
  assert.ok(Math.abs(v - (0.5 * 2 + 0.3 * 1) / 0.8) < 1e-9);
  assert.throws(() => xgWeighted([]));
});

test("scoreMatrix: rho = 0 la Poisson doc lap nhu cu", () => {
  const a = scoreMatrix(1.5, 1.2), b = scoreMatrix(1.5, 1.2, 10, 0);
  assert.deepEqual(a, b);
});

test("Dixon-Coles: ma tran van cong 1 va tang xac suat hoa", () => {
  const base = scoreMatrix(1.5, 1.2), dc = scoreMatrix(1.5, 1.2, 10, DC_RHO);
  let t = 0; dc.forEach((r) => r.forEach((x) => (t += x)));
  assert.ok(Math.abs(t - 1) < 1e-12);
  const o0 = outcome1x2(base), o1 = outcome1x2(dc);
  assert.ok(o1.draw > o0.draw);
  assert.ok(o1.home < o0.home && o1.away < o0.away);
  assert.ok(dc[0][0] > base[0][0] && dc[1][1] > base[1][1]);
  assert.ok(dc[1][0] < base[1][0] && dc[0][1] < base[0][1]);
});

test("Dixon-Coles: lambda lon van khong ra xac suat am", () => {
  const dc = scoreMatrix(4, 4, 10, DC_RHO);
  dc.forEach((r) => r.forEach((x) => assert.ok(x >= 0)));
});
