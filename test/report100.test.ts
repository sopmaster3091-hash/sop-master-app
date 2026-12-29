import { test } from "node:test";
import assert from "node:assert/strict";
import { bestWeight, report100 } from "../src/report100.ts";

const row = (i: number, code: string, result: string, pnl: number) => ({ match_id: `2026_${String(i).padStart(4, "0")}`, audit_payload: { results: [{ code, result, pnl }] } });

test("chua du 100 tran thi khong gui", () => {
  assert.equal(report100(Array.from({ length: 99 }, (_, i) => row(i, "OU_OVER_3", "WIN", 1)), 0), null);
});
test("khoi thu hai: co ti le tung khoi, cong don va loai keo dang lo", () => {
  const rows = Array.from({ length: 200 }, (_, i) => (i < 100 ? row(i, "1X2_HOME_null", i < 60 ? "WIN" : "LOSE", i < 60 ? 2 : -1) : row(i, "CORNER_OU_OVER_9", i < 148 ? "WIN" : "LOSE", i < 148 ? 0.5 : -1)));
  const t = report100(rows, 1)!.text;
  assert.ok(t.includes("Trận 1–100: 100 kèo, thắng 60, thua 40, hòa 0, tỉ lệ 60.0%"), t);
  assert.ok(t.includes("TỔNG 200 trận: 200 kèo, thắng 108, thua 92, hòa 0, tỉ lệ 54.0%"), t);
  assert.ok(t.includes("Tài/Xỉu góc → CẦN SỬA") && t.includes("1X2 → ổn"), t);
  assert.equal(report100(rows, 2), null);
});
test("trong so de xuat: can du 100 cua, mo hinh dung hon nha cai thi w cao", () => {
  const r = (i: number) => ({ market: "OU", model_prob: i % 2 ? 0.9 : 0.1, market_prob: 0.5, result: i % 2 ? "WIN" : "LOSE" });
  assert.equal(bestWeight(Array.from({ length: 99 }, (_, i) => r(i)), "OU"), null);
  assert.equal(bestWeight(Array.from({ length: 100 }, (_, i) => r(i)), "OU")!.w, 1);
});
