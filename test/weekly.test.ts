import { test } from "node:test";
import assert from "node:assert/strict";
import { formatReport, summarize, weekWindow } from "../src/weeklyReport.ts";

test("tuan: tu 06:00 thu Sau truoc den 06:00 thu Sau nay (GMT+7)", () => {
  const w = weekWindow(new Date("2026-12-24T23:00:00Z"));   // 06:00 thu Sau 25/12 GMT+7
  assert.equal(w.fromUtc, "2026-12-17T23:00:00.000Z"); assert.equal(w.toUtc, "2026-12-24T23:00:00.000Z");
  assert.equal(w.label, "06:00 18/12 – 06:00 25/12/2026");
  assert.equal(weekWindow(new Date("2026-12-30T05:00:00Z")).toUtc, "2026-12-24T23:00:00.000Z", "chay tay giua tuan: lay tuan tron gan nhat");
  assert.equal(weekWindow(new Date("2026-12-24T22:59:00Z")).toUtc, "2026-12-17T23:00:00.000Z", "chua toi 06:00 thu Sau");
});

test("tong ket: dem thang/thua/hoa tung tang, bo qua tang khong co ke", () => {
  const s = summarize([
    { tier1_result_pnl: 10, tier2_result_pnl: -5, tier3_result_pnl: null, tier4_result_pnl: null, net_pnl_coin: 5 },
    { tier1_result_pnl: -4, tier2_result_pnl: 0, tier3_result_pnl: null, tier4_result_pnl: null, net_pnl_coin: -4 },
    { tier1_result_pnl: null, tier2_result_pnl: "7.5" as never, tier3_result_pnl: null, tier4_result_pnl: null, net_pnl_coin: 7.5 },
  ]);
  assert.equal(s.matches, 3); assert.equal(s.net, 8.5);
  assert.deepEqual(s.tiers[0], { n: 2, win: 1, loss: 1, push: 0, pnl: 6 });
  assert.deepEqual(s.tiers[1], { n: 3, win: 1, loss: 1, push: 1, pnl: 2.5 });
  assert.equal(s.tiers[2].n, 0);
  const t = formatReport(s, s, "15/12–21/12/2026");
  assert.ok(t.includes("Tổng: +8.50 coin (3 trận kiểm toán)") && t.includes("Tầng 1: 2 kèo (1 thắng, 1 thua) +6.00") && t.includes("Tầng 3 (xiên): không có kèo") && t.includes("không nhận cược thật"));
  assert.ok(formatReport(summarize([]), s, "x").includes("chưa có trận nào được kiểm toán"));
  assert.ok(formatReport(summarize([{ tier1_result_pnl: -3, tier2_result_pnl: null, tier3_result_pnl: null, tier4_result_pnl: null, net_pnl_coin: -3 }]), s, "x").includes("Tổng: -3.00"));
});

