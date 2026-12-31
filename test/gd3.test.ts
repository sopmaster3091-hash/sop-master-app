// Kiem thu rieng cho GD3 (Lockin): public/gd3.js, gd3.css va cac cot lien quan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { COLUMNS_FOR_TEST } from "../src/matchesApi.ts";

const lib: { exports: any } = { exports: {} };
new Function("module", "exports", readFileSync(new URL("../public/lib.js", import.meta.url), "utf-8"))(lib, lib.exports);
const S = lib.exports;
const g3src = readFileSync(new URL("../public/gd3.js", import.meta.url), "utf-8");
const gmod: { exports: any } = { exports: {} };
new Function("module", "exports", "SopLib", g3src)(gmod, gmod.exports, S);
const G = gmod.exports;
const CTX = { lang: "vi", tz: "Asia/Ho_Chi_Minh", now: Date.parse("2026-12-07T10:00:00Z") };   // truoc gio da cua du lieu mau
const clean = (h: string) => assert.ok(!/undefined|null|NaN/.test(h), "khong duoc co undefined/null/NaN");

const P = (id: number, name: string, pos: string, grid: string, number: number) => ({ id: String(id), name, pos, grid, number });
const HOME = [P(1, "M. Dituro", "G", "1:1", 1), P(2, "B. Sangaré", "D", "2:1", 2), P(3, "V. Chust", "D", "2:2", 23), P(4, "P. Bigas", "D", "2:3", 6), P(5, "R. Revivo", "D", "2:4", 3),
  P(6, "M. Neto", "M", "3:1", 16), P(7, "G. Villar", "M", "3:2", 12), P(8, "M. Aguado", "M", "3:3", 8), P(9, "T. Morente", "F", "4:1", 20), P(10, "F. Nino", "F", "4:2", 14), P(11, "G. Valera", "F", "4:3", 11)];
const AWAY = [P(21, "O. Vlachodimos", "G", "1:1", 1), P(22, "G. Suazo", "D", "2:1", 17), P(23, "K. Salas", "D", "2:2", 4), P(24, "A. Castrin", "D", "2:3", 5), P(25, "J. Iglesias", "D", "2:4", 2),
  P(26, "G. Kochorashvili", "M", "3:1", 8), P(27, "L. Agoumé", "M", "3:2", 6), P(28, "F. Correia", "M", "4:1", 20), P(29, "Y. Fofana", "M", "4:2", 24), P(30, "R. Vargas", "M", "4:3", 11), P(31, "L. Stassin", "F", "5:1", 19)];
const base: any = { match_id: "20261207_LALIGA_elche_sevilla", kickoff_time_gmt7: "2026-12-07T17:30:00Z", league_name: "La Liga", league_code: "LALIGA", home_team: "Elche", away_team: "Sevilla", match_title: "Elche vs Sevilla" };
const locked = { ...base, execution_status: "FINAL_LOCKED", official_lineup_check: true, risk_level_label: "MEDIUM", lock_timestamp: "2026-12-07T16:15:00Z",
  tier1_line_odds_stakes: { market_code: "AH_AWAY_-0.5", odds: 1.96, stake: 45, p_final: 0.57, edge: 0.061 }, tier2_line_odds_stakes: { market_code: "OU_UNDER_3", odds: 1.94, stake: 35 },
  top3_predictions_summary: [{ market_code: "AH_AWAY_-0.5", odds: 1.96, p_final: 0.57, edge: 0.061 }],
  home_lineup_starters: HOME, away_lineup_starters: AWAY, lockin_formation: { home: "4-3-3", away: "4-2-3-1" }, home_logo: "https://example.com/elche.png" };

const HIDDEN = /LFI|RQI|lfi_|rqi|core_axis|truc doc|trục dọc|tactical_synergy|lockin_labels|lockin_codes|sở trường|so truong|canh bao/i;

test("the tran GD3: chi co trang thai va nut bam, KHONG hien du doan hay chi so thuat toan", () => {
  const h = G.lockCardHtml(locked, { ...CTX, pinned: false });
  assert.ok(h.includes("ĐÃ CHỐT") && h.includes("Chốt lúc 23:15") && h.includes("data-pin="));
  for (const k of ["lineup", "top3", "t1", "t2"]) assert.ok(h.includes(`data-modal="${k}"`), k);
  assert.ok(h.includes("Tầng 1") && h.includes("Tầng 2") && h.includes("3 dự đoán") && h.includes("Đội hình"));
  // du doan phai an sau nut bam
  assert.ok(!/1\.96|45 Coin|35 Coin|Under|Chấp|57\.0/.test(h), "kem, gia, Coin khong duoc hien tren the");
  assert.ok(!HIDDEN.test(h));
  clean(h);
  assert.ok(G.lockCardHtml(base, { ...CTX, pinned: true }).includes("CHỜ ĐỘI HÌNH"));
  assert.ok(G.lockCardHtml({ ...base, execution_status: "CIRCUIT_BREAKER_CANCELLED" }, { ...CTX, pinned: false }).includes("PHANH TRẬN"));
  assert.ok(G.lockCardHtml(base, { ...CTX, pinned: false }).includes("pred off"), "chua co keo thi nut mo di");
});

test("cua so Tang 1/Tang 2/Top 3: hien keo, gia, Coin, xac suat, edge, rui ro; thieu thi bao ro", () => {
  const t1 = G.modalHtml("t1", locked, CTX);
  assert.ok(t1.includes("Tầng 1 · Chính") && t1.includes("Chấp · Đội khách +0.50") && t1.includes("1.96") && t1.includes("45 Coin") && t1.includes("57.0%") && t1.includes("+6.1%") && t1.includes("Vừa"));
  const t2 = G.modalHtml("t2", locked, CTX);
  assert.ok(t2.includes("Tầng 2 · Dự phòng") && t2.includes("Tài/Xỉu · Xỉu 3.00") && t2.includes("35 Coin"));
  const top = G.modalHtml("top3", { ...locked, top3_predictions_summary: JSON.stringify(locked.top3_predictions_summary) }, CTX);
  assert.ok(top.includes("Chấp · Đội khách +0.50") && top.includes("57.0%"));
  assert.ok(G.modalHtml("t1", base, CTX).includes("Không đủ yêu cầu"));
  assert.ok(G.modalHtml("t1", { ...locked, execution_status: "CIRCUIT_BREAKER_CANCELLED" }, CTX).includes("phanh"));
  assert.ok(G.modalHtml("top3", base, CTX).includes("Chưa có dữ liệu"));
  for (const h of [t1, t2, top]) { assert.ok(!HIDDEN.test(h)); clean(h); }
});

test("cua so doi hinh dang san bong: doi nha tren, thu mon sat vach tren; doi khach duoi, thu mon o day san", () => {
  const h = G.modalHtml("lineup", locked, CTX);
  assert.ok(h.includes("Đội hình chính thức") && h.includes('class="pitch"') && h.includes("4-3-3") && h.includes("4-2-3-1") && h.includes("https://example.com/elche.png"));
  const iDituro = h.indexOf("M. Dituro"), iSangare = h.indexOf("B. Sangaré"), iValera = h.indexOf("G. Valera");
  assert.ok(iDituro < iSangare && iSangare < iValera, "doi nha: thu mon -> hau ve -> tien dao");
  const iStassin = h.indexOf("L. Stassin"), iKoch = h.indexOf("G. Kochorashvili"), iSuazo = h.indexOf("G. Suazo"), iVlach = h.indexOf("O. Vlachodimos");
  assert.ok(iValera < iStassin && iStassin < iKoch && iKoch < iSuazo && iSuazo < iVlach, "doi khach: tien dao gan giua san, thu mon duoi cung");
  assert.ok(h.includes(">23<") && h.includes(">24<") && h.includes(">19<"), "co so ao");
  assert.equal((h.match(/class="pl"/g) || []).length, 22);
  assert.deepEqual(G.rowsOf(HOME).map((r: any[]) => r.length), [1, 4, 3, 3]);
  assert.deepEqual(G.rowsOf(AWAY).map((r: any[]) => r.length), [1, 4, 2, 3, 1]);
  clean(h);
});

test("doi hinh: thieu o luoi van xep theo vi tri; chua co doi hinh thi bao; the vang/doi nguoi chi hien khi du lieu co", () => {
  const noGrid = HOME.map((p) => ({ ...p, grid: null }));
  assert.deepEqual(G.rowsOf(noGrid).map((r: any[]) => r.length), [1, 4, 3, 3]);
  assert.ok(G.modalHtml("lineup", { ...base }, CTX).includes("Chưa có đội hình chính thức"));
  const withMarks = G.lineupHtml({ ...locked, home_lineup_starters: HOME.map((p, i) => (i === 7 ? { ...p, card: "yellow" } : i === 6 ? { ...p, sub_out: true } : p)), away_logo: "javascript:alert(1)", home_logo: "http://x/y.png" }, CTX);
  assert.ok(withMarks.includes('class="yc"') && withMarks.includes('class="so"'));
  assert.ok(!withMarks.includes("javascript:") && !withMarks.includes("http://x/y.png"), "chi nhan logo https");
  assert.ok(!G.lineupHtml(locked, CTX).includes('class="yc"'));
  const evil = G.lineupHtml({ ...locked, home_lineup_starters: [{ ...HOME[0], name: "<img src=x onerror=alert(1)>" }] }, CTX);
  assert.ok(!evil.includes("<img src=x") && evil.includes("&lt;img"));
});

test("bang xien: hai nut Tang 3/4 co so phieu; noi dung chi hien trong cua so", () => {
  const k = (tier: number, legs: number) => ({ ticket_id: "T" + tier, tier, legs, gross_odds: 2.71, total_edge: 0.052, stake_coin: 15, deadline_at: "2026-12-07T17:25:00Z",
    legs_detail: [{ match_id: "a", match_title: "Venezia vs Sassuolo", kickoff_time_gmt7: "2026-12-07T17:30:00Z", market_code: "1X2_HOME", odds: 1.59 }, { match_id: "b", match_title: "Fiorentina vs Cagliari", kickoff_time_gmt7: "2026-12-07T19:45:00Z", market_code: "OU_OVER_2.75", odds: 1.7 }] });
  const board = G.boardHtml([k(3, 2), k(3, 3), k(4, 5)], CTX);
  assert.ok(board.includes("Bảng xiên") && board.includes('data-modal="p3"') && board.includes('data-modal="p4"') && board.includes("Tầng 3 · Xiên") && board.includes("Tầng 4 · Tỷ số &amp; Xiên dài"));
  assert.ok(/<span class="cnt">2<\/span>/.test(board) && /<span class="cnt">1<\/span>/.test(board));
  assert.ok(!board.includes("Venezia") && !board.includes("2.71"), "chua bam thi khong thay phieu");
  const m3 = G.modalHtml("p3", {}, { ...CTX, parlays: [k(3, 2), k(4, 5)] });
  assert.ok(m3.includes("Tầng 3 · Xiên") && m3.includes("Venezia vs Sassuolo") && m3.includes("2.71") && m3.includes("15 Coin") && m3.includes("Hạn chốt 08/12 - 00:25") && !m3.includes("5 chân"));
  assert.ok(G.modalHtml("p4", {}, { ...CTX, parlays: [] }).includes("Chưa có phiếu xiên"));
  assert.ok(G.boardHtml([], CTX).includes('<span class="cnt">0</span>'));
  const sc = { ...CTX, matches: [{ home_team: "Hull", away_team: "Leeds", tier4_score_code_odds_stakes: { market_code: "CS_0-0", odds: 12, stake: 5 } }] };
  assert.ok(G.boardHtml([k(4, 5)], sc).includes('<span class="cnt">2</span>'));
  assert.ok(G.modalHtml("p4", {}, { ...sc, parlays: [] }).includes("Hull"));
  clean(m3); clean(board);
});

test("GD3 co du 6 ngon ngu cho moi khoa moi them", () => {
  for (const k of ["simNote", "stLocked", "btnLineup", "lineupTitle", "tierWord", "noPick", "btnTop3", "parlayTitle", "parlayNone", "brakeNote"]) for (const l of ["en", "fr", "es", "de", "it", "vi"]) assert.ok(S.T[k]?.[l], `${k}.${l}`);
  assert.ok(G.lockCardHtml(locked, { lang: "en", tz: "UTC", pinned: false }).includes("LOCKED"));
});

test("an thuat toan: view cong khai, API va ma giao dien khong chua LFI/RQI/truc doc/ghi chu chien thuat/nhan canh bao", () => {
  const view = readFileSync(new URL("../supabase/migrations/20261201000800_merge_public_view.sql", import.meta.url), "utf-8").replace(/--.*$/gm, "");
  const hid = /lfi_home_score|lfi_away_score|lineup_depth_rqi|core_axis_sanity|tactical_synergy_note|'labels'|'codes'/;
  assert.ok(!hid.test(view), "view cong khai khong duoc chua cot thuat toan");
  assert.ok(view.includes("e - 'role'"), "bo truong role khoi doi hinh");
  assert.ok(!hid.test(COLUMNS_FOR_TEST));
  assert.ok(!HIDDEN.test(g3src.replace(/\/\*[\s\S]*?\*\//, "")), "gd3.js khong tham chieu chi so an");
  const css = readFileSync(new URL("../public/gd3.css", import.meta.url), "utf-8");
  assert.ok(css.includes(".pitch"));
  assert.ok(readdirSync(new URL("../supabase/migrations/", import.meta.url)).length > 0);
});

test("marketText: duong chap luu theo doi nha, doi khach thi dao dau (loi Lecce-Inter 19/12: Inter chap 1.5 bi hien +1.50)", () => {
  assert.equal(G.marketText("AH_AWAY_1.5", "vi"), "Chấp · Đội khách -1.50", "khach chap 1.5 phai la -1.50");
  assert.equal(G.marketText("AH_HOME_1.5", "vi"), "Chấp · Đội nhà +1.50", "nha duoc chap 1.5 la +1.50");
  assert.equal(G.marketText("AH_AWAY_-0.5", "vi"), "Chấp · Đội khách +0.50", "khach duoc chap 0.5 la +0.50");
  assert.equal(G.marketText("AH_HOME_-0.5", "vi"), "Chấp · Đội nhà -0.50");
  assert.equal(G.marketText("AH_AWAY_0", "vi"), "Chấp · Đội khách 0.00");
});

test("GD3: da qua gio da ma chua FINAL_LOCKED thi hien LO CHOT, khong hien CO DOI HINH", () => {
  const verified = { ...base, execution_status: "T1H_LINEUP_VERIFIED", official_lineup_check: true };
  const late = { ...CTX, now: Date.parse("2026-12-07T17:45:00Z") };
  assert.ok(G.lockCardHtml(verified, late).includes("LỠ CHỐT"));
  assert.ok(!G.lockCardHtml(verified, late).includes("CÓ ĐỘI HÌNH"));
  assert.ok(G.lockCardHtml(verified, CTX).includes("CÓ ĐỘI HÌNH"));
  assert.ok(G.lockCardHtml({ ...base, execution_status: "FINAL_LOCKED" }, late).includes("ĐÃ CHỐT"));
});
