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
  assert.ok(h.includes("+1.9 Coin") && h.includes("tone-ok") && h.includes("data-pin="));
  assert.ok(h.includes('data-modal="a_res"') && h.includes('data-modal="a_pnl"'));
  assert.ok(!/36\.9|35 Coin|-35|Under|Chấp/.test(h), "lai/lo tung tang va kem khong hien tren the");
  assert.ok(!HIDDEN.test(h));
  clean(h);
  assert.ok(A.auditCardHtml({ ...done, tier1_result_pnl: -20 }, { ...CTX, pinned: false }).includes("tone-bad"));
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
  assert.ok(p.includes("Lãi / lỗ theo tầng") && p.includes("Tầng 1 · Chấp · Đội khách +0.50") && p.includes("+36.9 Coin") && p.includes("Tầng 2 · Tài/Xỉu · Xỉu 3.00") && p.includes("-35 Coin"));
  assert.ok(!p.includes("Xiên") && p.includes("Lãi / lỗ ròng") && p.includes("+1.9 Coin"));
  assert.ok(!HIDDEN.test(p)); clean(p);
  const e = A.modalHtml("a_pnl", base, CTX);
  assert.ok(e.includes("Tầng 1") && e.includes("Tầng 2") && e.includes("—")); clean(e);
  assert.equal(A.modalHtml("khac", base, CTX), "");
});

test("tong ket trong ngay: so tran da kiem toan, lai/lo rong, so tran co lai", () => {
  const h = A.summaryHtml([done, { ...done, match_id: "b", tier1_result_pnl: 15, net_pnl_coin: -20 }, { ...base, match_id: "c" }, { ...base, match_id: "d", ft_score_actual: "1-1", audit_verified: false }], CTX);
  assert.ok(h.includes("2/4") && h.includes("-5.6 Coin") && h.includes("1/2"));
  assert.ok(A.summaryHtml([base], CTX).includes("0/1") && !/\d Coin/.test(A.summaryHtml([base], CTX)));
  assert.ok(A.summaryHtml([], CTX).includes("0/0"));
  clean(h);
});

test("tong ket hang 2: keo co lai, lai/lo xien, xien co lai; lai/lo rong gom ca xien", () => {
  const tk = [{ tier: 3, legs: 2, status: "SETTLED", stake_coin: 30, result_pnl: -30 }];
  const h = A.summaryHtml([done], CTX, tk);
  assert.ok(h.includes("-28.1 Coin"));   // 36.9 - 35 - 30
  assert.ok(h.includes("Kèo có lãi") && h.includes("1/2 (50%)") && h.includes("-30 Coin") && h.includes("0/1 (0%)"));
  const none = A.summaryHtml([done], CTX, []);
  assert.ok(none.includes("- Coin") && none.includes("- (-%)"));
  // 5 thang, 5 thua, 1 hoa => 5/10 (50%)
  const ms = [10, 10, 10, 10, 10, -10, -10, -10, -10, -10, 0].map((v, i) => ({ ...done, match_id: "h" + i, tier1_result_pnl: v, tier2_result_pnl: null }));
  assert.ok(A.summaryHtml(ms, CTX, []).includes("5/10 (50%)"));
  clean(h); clean(none);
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

// ---- Phat goc va the phat trong cua so Ket qua tran dau ----
const starters = (team: string, names: string[]) => names.map((player) => ({ team, player }));
const roster = [...starters("Elche", ["A. Uno", "B. Dos", "C. Tres", "D. Cuatro", "E. Cinco", "F. Seis"]), ...starters("Sevilla", ["G. Siete", "H. Ocho", "I. Nueve", "J. Diez", "K. Once", "L. Doce"])];
const withCards = (cards: any[], extra: any = {}) => ({ ...done, corners_actual: { home: 7, away: 3 }, cards_actual: cards, g4a_players: roster, ...extra });

test("GD4 ket qua: dong phat goc va the phat nam duoi bang, the vang 1, do 2, hai vang thanh do 3", () => {
  const cards = [
    { minute: 20, team: "Elche", player: "A. Uno", card: "yellow card" },
    { minute: 55, team: "Sevilla", player: "G. Siete", card: "red card" },
    { minute: 60, team: "Elche", player: "B. Dos", card: "yellow card" },
    { minute: 78, team: "Elche", player: "B. Dos", card: "yellow red card" },
  ];
  const c = A.cardsOf(withCards(cards));
  assert.equal(c.home, 1 + 3, "A.Uno vang 1 + B.Dos vang roi vang thu hai thanh do = 3");
  assert.equal(c.away, 2, "do thang = 2");
  assert.equal(c.items.length, 3, "vang dau va the vang-do cua cung cau thu gop mot dong");
  const h = A.modalHtml("a_res", withCards(cards), CTX);
  assert.ok(h.includes("Phạt góc") && h.includes("7 – 3") && h.includes("Thẻ phạt") && h.includes("4 – 2"));
  assert.ok(h.includes("ck-y") && h.includes("ck-r") && h.includes("ck-yr"));
  assert.ok(h.indexOf("Trạng thái") < h.indexOf("Phạt góc") && h.indexOf("Phạt góc") < h.indexOf("Thẻ phạt"));
  clean(h);
});

test("GD4 ket qua: hai the vang roi nhau (khong co the vang-do) cung tinh 3; vang roi do thang cung 3", () => {
  const two = A.cardsOf(withCards([{ minute: 30, team: "Elche", player: "A. Uno", card: "yellow card" }, { minute: 70, team: "Elche", player: "A. Uno", card: "yellow card" }]));
  assert.equal(two.home, 3); assert.equal(two.items[0].kind, "yr");
  const yThenR = A.cardsOf(withCards([{ minute: 30, team: "Sevilla", player: "G. Siete", card: "yellow card" }, { minute: 70, team: "Sevilla", player: "G. Siete", card: "red card" }]));
  assert.equal(yThenR.away, 3); assert.equal(yThenR.items[0].kind, "r");
  const onlySecond = A.cardsOf(withCards([{ minute: 70, team: "Elche", player: "A. Uno", card: "second yellow" }]));
  assert.equal(onlySecond.home, 3);
});

test("GD4 ket qua: chi tinh cau thu da vao san (bo huan luyen vien, ghe du bi khong ra san)", () => {
  const cards = [
    { minute: 10, team: "Elche", player: null, card: "yellow card" },
    { minute: 12, team: "Elche", player: "Z. Huan Luyen", card: "yellow card" },
    { minute: 40, team: "Elche", player: "F. Seis", card: "yellow card" },
  ];
  const c = A.cardsOf(withCards(cards));
  assert.equal(c.items.length, 1); assert.equal(c.home, 1);
  const noRoster = A.cardsOf(withCards(cards, { g4a_players: null }));
  assert.equal(noRoster.items.length, 2, "chua co danh sach ra san: chi bo su kien khong co ten, khong doan them");
});

test("GD4 ket qua: chua co du lieu goc/the thi hien dau gach, co du lieu nhung 0 the thi 0 - 0", () => {
  const h = A.modalHtml("a_res", done, CTX);
  assert.ok(h.includes("Phạt góc") && h.includes("Thẻ phạt")); clean(h);
  assert.equal(A.cardsOf(done), null);
  assert.equal(A.cardsOf(withCards([])), null);   // nguon tra rong, khong co danh sach cau thu = chua co
  const roster = Array.from({ length: 22 }, (_, i) => ({ team: "x", player: "P" + i }));
  const z = A.modalHtml("a_res", { ...withCards([]), g4a_players: roster }, CTX);
  assert.ok(z.includes("0 – 0") && !z.includes("cardlist"));
  clean(z);
});

test("view cong khai co 3 cot moi o cuoi, khong lo phut thi dau", () => {
  const sql = read("../supabase/migrations/20261225000300_public_view_logo_fallback.sql");
  for (const c of ["corners_actual", "cards_actual", "g4a_players"]) { assert.ok(sql.includes(c), c); assert.ok(COLUMNS_FOR_TEST.split(",").includes(c), c); }
  assert.ok(!/minutes_played|substitutions/.test(sql));
  assert.match(sql, /drop\s+view\s+if\s+exists\s+v_public_matches\s*;\s*create\s+view\s+v_public_matches/i);
});

test("GD4 ket qua: tran Fiorentina - Bologna 20/12 theo LiveScore => the phat 5 - 4", () => {
  const F = "Fiorentina", B = "Bologna", y = "yellow card";
  const cards = [
    { minute: 19, team: F, player: "R. Dragusin", card: y }, { minute: 34, team: B, player: "O. E. Azzouzi", card: y }, { minute: 37, team: F, player: "V. Viery", card: y },
    { minute: 41, team: B, player: "N. Zortea", card: y }, { minute: 45, team: F, player: "C. R. I. Oulai", card: y }, { minute: 54, team: F, player: "C. R. I. Oulai", card: "yellow red card" },
    { minute: 59, team: B, player: "M. Darmian", card: y }, { minute: 79, team: B, player: "J. Miranda", card: y },
  ];
  const m = { ...done, home_team: F, away_team: B, corners_actual: { home: 5, away: 5 }, cards_actual: cards, g4a_players: null };
  const c = A.cardsOf(m);
  assert.equal(c.home, 5, "Dragusin 1 + Viery 1 + Oulai (vang roi vang thu hai thanh do) 3"); assert.equal(c.away, 4);
  assert.equal(c.items.filter((i: any) => i.kind === "yr").length, 1);
  const h = A.modalHtml("a_res", m, CTX);
  assert.ok(h.includes("5 – 4") && h.includes("ck-yr")); clean(h);
});

test("GD4: lai/lo rong GOM ky so Tang 4; ty le \"keo co lai\" chi dem Tang 1+2; 3 o moi: lai/lo ty so, ty so co lai, tong tuan T6-T6", () => {
  const base = { ...done, tier1_result_pnl: 20, tier2_result_pnl: -35 };
  const m = { ...base, tier4_score_code_odds_stakes: { market: "CS", market_code: "CS_2-1", selection: "2-1", odds: 9, stake: 5 }, tier4_score_result_pnl: -5, net_pnl_coin: -20 };
  const h = A.modalHtml("a_pnl", m, CTX);
  assert.ok(h.includes("Tầng 4 · Tỷ số chính xác · 2 - 1") && h.includes("-5") && h.includes("-20"), h);
  assert.ok(h.indexOf("Tỷ số chính xác") < h.lastIndexOf("-20"), "dong ty so nam TRUOC dong lai/lo rong");
  clean(h);
  assert.ok(!A.modalHtml("a_pnl", done, CTX).includes("Tỷ số chính xác"), "khong co ky so thi khong co dong do");
  // the tran: lai/lo rong gom ky so
  assert.ok(A.auditCardHtml(m, CTX).includes("-20"), "the tran hien lai/lo rong da gom ky so");
  // tong ket: 2 tran. Tran 1: T1 +20, T2 -35, ky so -5 => -20. Tran 2: T1 -45, ky so +40 => -5.
  const b = { ...m, match_id: "b", tier1_result_pnl: -45, tier2_result_pnl: null, tier4_score_result_pnl: 40, net_pnl_coin: -5 };
  const sum = A.summaryHtml([m, b], { ...CTX, tz: "Asia/Ho_Chi_Minh", week: { net: 12.5, from: "2026-12-24T23:00:00.000Z", to: "2026-12-31T23:00:00.000Z" } }, []);
  assert.ok(sum.includes("-25"), "lai/lo rong = -20 + -5 = -25 (da gom ky so): " + sum);
  assert.ok(sum.includes("1/3 (33,3%)"), "keo co lai chi dem Tang 1+2 (1 thang / 3 keo), ky so khong lam doi: " + sum);
  assert.ok(sum.includes("Lãi / lỗ tỷ số") && sum.includes("+35"), sum);
  assert.ok(sum.includes("Tỷ số có lãi") && sum.includes("1/2 (50%)"), sum);
  assert.ok(sum.includes("06:00 25/12 – 06:00 01/01") && sum.includes("+12.5"), sum);
  // khong co ky so, chua co tong tuan: 3 o van hien, o trong
  const none = A.summaryHtml([base], CTX, []);
  assert.ok(none.includes("Lãi / lỗ tỷ số") && none.includes("Tỷ số có lãi") && none.includes("Tuần T6–T6") && none.includes("- (-%)"), none);
});

test("o lai tuan doi theo mui gio; bang xien cuoi GD4 ghi thang/thua tung tran", () => {
  const week = { net: 1, from: "2026-12-24T23:00:00.000Z", to: "2026-12-31T23:00:00.000Z" };
  assert.ok(A.summaryHtml([base], { ...CTX, tz: "UTC", week }, []).includes("23:00 24/12 – 23:00 31/12"));
  const k = { ticket_id: "20261229_T3_001", tier: 3, legs: 2, gross_odds: 3.5, stake_coin: 15, status: "SETTLED", result_pnl: -15, legs_detail: [
    { match_title: "Tottenham vs Brighton", market_code: "OU_OVER_2.5", odds: 1.9, ft: "3-1", result: "WIN", kickoff_time_gmt7: "2026-12-30T02:30:00+07:00" },
    { match_title: "Hull vs Leeds", market_code: "OU_UNDER_2.5", odds: 1.85, ft: "0-5", result: "LOSE", kickoff_time_gmt7: "2026-12-30T02:30:00+07:00" }] };
  const list = A.parlayHtml([k], CTX), pop = A.parlayModalHtml(k, CTX);
  for (const x of ["Bảng xiên", "Tầng 3 · Xiên 2", "-15 Coin", 'data-modal="a_xien"']) assert.ok(list.includes(x), x);
  assert.ok(!list.includes("Hull vs Leeds"), "chi tiet chi nam trong popup");
  for (const x of ["Xiên 2", "Thắng", "Thua", "0 - 5", "Hull vs Leeds"]) assert.ok(pop.includes(x), x);
  assert.ok(!(list + pop).includes("chân"));
});
