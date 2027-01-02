import { test } from "node:test";
import assert from "node:assert/strict";
import { formatReport, summarize, weekWindow } from "../src/weeklyReport.ts";

test("tuan: tu 07:00 thu Sau truoc den 07:00 thu Sau nay (GMT+7)", () => {
  const w = weekWindow(new Date("2026-12-25T00:00:00Z"));   // 07:00 thu Sau 25/12 GMT+7
  assert.equal(w.fromUtc, "2026-12-18T00:00:00.000Z"); assert.equal(w.toUtc, "2026-12-25T00:00:00.000Z");
  assert.equal(w.label, "07:00 18/12 – 07:00 25/12/2026");
  assert.equal(weekWindow(new Date("2026-12-30T05:00:00Z")).toUtc, "2026-12-25T00:00:00.000Z", "chay tay giua tuan: lay tuan tron gan nhat");
  assert.equal(weekWindow(new Date("2026-12-24T23:59:00Z")).toUtc, "2026-12-18T00:00:00.000Z", "chua toi 07:00 thu Sau");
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
  assert.ok(t.includes("Tổng: +8.50 coin (3 trận kiểm toán, đã gồm kèo tỷ số)") && t.includes("Tầng 1: 2 kèo (1 thắng, 1 thua) +6.00") && t.includes("Tầng 3 (xiên): không có kèo") && t.includes("không nhận cược thật"));
  assert.equal(s.score.n, 0); assert.ok(t.includes("Tỷ số (Tầng 4): không có kèo"));
  assert.ok(formatReport(summarize([]), s, "x").includes("chưa có trận nào được kiểm toán"));
  assert.ok(formatReport(summarize([{ tier1_result_pnl: -3, tier2_result_pnl: null, tier3_result_pnl: null, tier4_result_pnl: null, net_pnl_coin: -3 }]), s, "x").includes("Tổng: -3.00"));
});


test("tuan: ky so Tang 4 co dong rieng trong mail va nam trong tong; tuan dang chay cung moc 07:00 thu Sau", async () => {
  const { currentWeekWindow, weekWindow } = await import("../src/weeklyReport.ts");
  const rows = [
    { tier1_result_pnl: 20, tier2_result_pnl: -35, tier3_result_pnl: null, tier4_result_pnl: null, tier4_score_result_pnl: 40, net_pnl_coin: 25 },
    { tier1_result_pnl: -45, tier2_result_pnl: null, tier3_result_pnl: null, tier4_result_pnl: null, tier4_score_result_pnl: -5, net_pnl_coin: -50 },
    { tier1_result_pnl: 10, tier2_result_pnl: null, tier3_result_pnl: null, tier4_result_pnl: null, net_pnl_coin: 10 },
  ];
  const s = summarize(rows);
  assert.deepEqual(s.score, { n: 2, win: 1, loss: 1, push: 0, pnl: 35 }); assert.equal(s.net, -15);
  const t = formatReport(s, s, "x");
  assert.ok(t.includes("Tỷ số (Tầng 4, đơn lẻ): 2 kèo (1 trúng, 1 trượt) +35.00") && t.includes("Tổng: -15.00 coin"), t);
  // thu Bay 27/12/2026 (GMT+7): tuan dang chay bat dau 07:00 thu Sau 25/12 (= 00:00 UTC thu Sau 25/12), ket thuc 07:00 thu Sau 01/01
  const now = new Date("2026-12-27T09:00:00Z");
  const cur = currentWeekWindow(now);
  assert.equal(cur.fromUtc, "2026-12-25T00:00:00.000Z"); assert.equal(cur.toUtc, "2027-01-01T00:00:00.000Z"); assert.equal(cur.label, "25/12–01/01");
  assert.equal(weekWindow(now).toUtc, cur.fromUtc, "tuan tron gan nhat (mail) ket thuc dung luc tuan dang chay bat dau");
  // ngay giua hai tuan: dung 07:00 thu Sau thi tuan moi bat dau
  assert.equal(currentWeekWindow(new Date("2026-12-25T00:00:00Z")).fromUtc, "2026-12-25T00:00:00.000Z");
  assert.equal(currentWeekWindow(new Date("2026-12-24T23:59:59Z")).toUtc, "2026-12-25T00:00:00.000Z");
});

test("xien dem theo ve, khong theo tran co chan xien; tien giu nguyen", () => {
  const leg = { tier1_result_pnl: null, tier2_result_pnl: null, tier3_result_pnl: -7.5, tier4_result_pnl: null, net_pnl_coin: -7.5 };
  const s = summarize([leg, leg, leg, leg], [{ ticket_id: "a", tier: 3, result_pnl: -15 }, { ticket_id: "b", tier: 3, result_pnl: -15 }]);
  assert.deepEqual([s.tiers[2].n, s.tiers[2].loss, s.tiers[2].pnl], [2, 2, -30]);
  assert.ok(formatReport(s, s, "x").includes("2 vé (0 thắng, 2 thua) -30.00"));
});
