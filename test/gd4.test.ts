// Kiem thu rieng cho GD4 (Audit): public/gd4.js, gd4.css va cac cot lien quan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COLUMNS_FOR_TEST } from "../src/matchesApi.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf-8");
const lib: { exports: any } = { exports: {} };
new Function("module", "exports", read("../public/lib.js"))(lib, lib.exports);
const S = lib.exports;
const g3: { exports: any } = { exports: {} };
new Function("module", "exports", "SopLib", read("../public/gd3.js"))(g3, g3.exports, S);
const g4src = read("../public/gd4.js");
const g4: { exports: any } = { exports: {} };
new Function("module", "exports", "SopLib", "SopGd3", g4src)(g4, g4.exports, S, g3.exports);
const A = g4.exports;
const CTX = { lang: "vi", tz: "Asia/Ho_Chi_Minh" };
const clean = (h: string) => assert.ok(!/undefined|null|NaN/.test(h), "khong duoc co undefined/null/NaN");

const base: any = { match_id: "20261207_LALIGA_elche_sevilla", kickoff_time_gmt7: "2026-12-07T17:30:00Z", league_name: "La Liga", league_code: "LALIGA", home_team: "Elche", away_team: "Sevilla", match_title: "Elche vs Sevilla" };
const done = { ...base, ft_score_actual: "2-1", audit_verified: true, xg_home_actual: 1.32, xg_away_actual: 0.85, tier1_market_code: "AH_AWAY_-0.5", tier2_market_code: "OU_UNDER_3",
  tier1_result_pnl: 36.9, tier2_result_pnl: -35, tier3_result_pnl: 0, tier4_result_pnl: 12.5, net_pnl_coin: 14.4 };
const HIDDEN = /xg_variance|root_cause|clv|rcii|calibration|L-0[1-4]/i;

test("the tran GD4: ty so, trang thai, lai/lo rong va hai nut; chi tiet tung tang chi hien khi bam", () => {
  const h = A.auditCardHtml(done, { ...CTX, pinned: false });
  assert.ok(h.includes("ĐÃ KIỂM TOÁN") && h.includes("2 - 1") && h.includes("Elche") && h.includes("Sevilla") && h.includes("08/12 - 00:30"));
  assert.ok(h.includes("+14.4 Coin") && h.includes("tone-ok") && h.includes("data-pin="));
  assert.ok(h.includes('data-modal="a_res"') && h.includes('data-modal="a_pnl"'));
  assert.ok(!/36\.9|35 Coin|-35|Under|Chấp/.test(h), "lai/lo tung tang va kem khong hien tren the");
  assert.ok(!HIDDEN.test(h));
  clean(h);
  assert.ok(A.auditCardHtml({ ...done, net_pnl_coin: -20 }, { ...CTX, pinned: false }).includes("tone-bad"));
  const doing = A.auditCardHtml({ ...base, ft_score_actual: "0-0", audit_verified: false }, { ...CTX, pinned: true });
  assert.ok(doing.includes("ĐANG KIỂM TOÁN") && doing.includes("0 - 0") && doing.includes("ĐÃ GHIM"));
  const none = A.auditCardHtml(base, { ...CTX, pinned: false });
  assert.ok(none.includes("CHƯA CÓ KẾT QUẢ") && none.includes(">–<") && none.includes("—"));
  clean(none); clean(doing);
});

test("cua so Ket qua: ty so cuoi, xG thuc te; xG chua co thi bao ro, khong dien thay", () => {
  const r = A.modalHtml("a_res", done, CTX);
  assert.ok(r.includes("Kết quả trận đấu") && r.includes("2 - 1") && r.includes("1.32 – 0.85") && r.includes("ĐÃ KIỂM TOÁN") && !r.includes("sáng hôm sau"));
  const w = A.modalHtml("a_res", { ...done, xg_home_actual: null, xg_away_actual: null }, CTX);
  assert.ok(w.includes("xG chính thức chưa có") && w.includes("—"));
  assert.ok(!A.modalHtml("a_res", base, CTX).includes("sáng hôm sau"), "chua co ty so thi khong noi ve xG");
  clean(r); clean(w);
});

test("cua so Lai/lo: tung tang kem thi truong cua Tang 1-2, Tang 3-4 la xien, tong rong; thieu thi bao", () => {
  const p = A.modalHtml("a_pnl", done, CTX);
  assert.ok(p.includes("Lãi / lỗ theo tầng") && p.includes("Tầng 1 · Chấp · Đội khách +0.50") && p.includes("+36.9 Coin") && p.includes("Tầng 2 · Tài/Xỉu · Under 3.00") && p.includes("-35 Coin"));
  assert.ok(p.includes("Tầng 3 · Xiên") && p.includes("Tầng 4 · Xiên") && p.includes("+12.5 Coin") && p.includes("Lãi / lỗ ròng") && p.includes("+14.4 Coin"));
  assert.ok(!HIDDEN.test(p)); clean(p);
  assert.ok(A.modalHtml("a_pnl", base, CTX).includes("Chưa có kết quả lãi lỗ"));
  assert.equal(A.modalHtml("khac", base, CTX), "");
});

test("tong ket trong ngay: so tran da kiem toan, lai/lo rong, so tran co lai", () => {
  const h = A.summaryHtml([done, { ...done, match_id: "b", net_pnl_coin: -20 }, { ...base, match_id: "c" }, { ...base, match_id: "d", ft_score_actual: "1-1", audit_verified: false }], CTX);
  assert.ok(h.includes("2/4") && h.includes("-5.6 Coin") && h.includes("1/2"));
  assert.ok(A.summaryHtml([base], CTX).includes("0/1") && !/Coin/.test(A.summaryHtml([base], CTX)));
  assert.ok(A.summaryHtml([], CTX).includes("0/0"));
  clean(h);
});

test("GD4 du 6 ngon ngu; ty so la chuoi tuy y van an toan (khong chen HTML)", () => {
  for (const k of ["simNote4", "auNone", "auDoing", "auDone", "auBtnResult", "auBtnPnl", "auPnlTitle", "auXgWait", "auSumNet"]) for (const l of ["en", "fr", "es", "de", "it", "vi"]) assert.ok(S.T[k]?.[l], `${k}.${l}`);
  assert.ok(A.auditCardHtml(done, { lang: "en", tz: "UTC", pinned: false }).includes("AUDITED"));
  assert.ok(!A.auditCardHtml({ ...done, ft_score_actual: "<script>x</script>" }, { ...CTX, pinned: false }).includes("<script>"));
  assert.equal(A.scoreText("3-0"), "3 - 0");
});

test("an chi so noi bo: view cong khai, API va ma giao dien GD4 khong chua CLV/RCII/ma loi goc/bien thien xG/hieu chinh mo hinh", () => {
  const view = read("../supabase/migrations/20261201000800_merge_public_view.sql").replace(/--.*$/gm, "");
  assert.ok(!/xg_variance|root_cause_category|clv_pct|rcii_index|model_calibration_action/.test(view), "view cong khai khong duoc chua cot noi bo cua GD4");
  assert.ok(!/xg_variance|root_cause_category|clv_pct|rcii_index|model_calibration_action/.test(COLUMNS_FOR_TEST));
  assert.ok(COLUMNS_FOR_TEST.includes("net_pnl_coin") && COLUMNS_FOR_TEST.includes("tier1_result_pnl") && COLUMNS_FOR_TEST.includes("xg_home_actual"));
  assert.ok(!HIDDEN.test(g4src.replace(/\/\*[\s\S]*?\*\//, "")));
  assert.ok(read("../public/gd4.css").includes(".ascore"));
});
