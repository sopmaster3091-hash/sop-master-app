import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// lib.js la ma chay trong trinh duyet (script thuong). Nap vao Node bang cach chay noi dung voi bien `module`.
const code = readFileSync(new URL("../public/lib.js", import.meta.url), "utf-8");
const mod: { exports: any } = { exports: {} };
new Function("module", "exports", code)(mod, mod.exports);
const S = mod.exports;

const LANGS = ["en", "fr", "es", "de", "it", "vi"];

test("6 ngon ngu: moi khoa deu co du ca 6 ban dich, khong rong", () => {
  assert.deepEqual(S.LANGS.map((l: any) => l.code), LANGS);
  for (const key of Object.keys(S.T)) {
    for (const lg of LANGS) {
      const v = S.T[key][lg];
      assert.ok(typeof v === "string" && v.trim().length > 0, `${key}.${lg} thieu`);
    }
  }
  assert.equal(S.t("fr", "empty"), "Aucun match ce jour-là.");
  assert.equal(S.t("xx", "empty"), S.T.empty.en);          // ngon ngu la -> tieng Anh
  assert.equal(S.t("en", "khong-co-khoa"), "khong-co-khoa");
});

test("nhan ra ngon ngu thiet bi", () => {
  assert.equal(S.detectLang("fr-CA"), "fr");
  assert.equal(S.detectLang("de"), "de");
  assert.equal(S.detectLang("vi-VN"), "vi");
  assert.equal(S.detectLang("pt-BR"), "en");
  assert.equal(S.detectLang(undefined), "en");
});

test("ngay bong da theo UTC: moi gio da chau Au cung mot ngay, khong lech nhu GMT+7", () => {
  assert.equal(S.todayFootballDay(new Date("2026-12-05T23:59:00Z")), "2026-12-05");
  assert.equal(S.todayFootballDay(new Date("2026-12-06T00:00:00Z")), "2026-12-06");
  for (const hhmm of ["11:30", "14:00", "16:30", "18:45", "20:00", "21:00"])
    assert.equal(S.footballDayOf(`2026-12-05T${hhmm}:00Z`), "2026-12-05");
  assert.equal(S.shiftDay("2026-12-31", 1), "2027-01-01");
  assert.equal(S.shiftDay("2027-03-01", -1), "2027-02-28");
  assert.equal(S.toApiDate("2026-12-06"), "20261206");
});

test("gio da hien thi theo mui gio nguoi dung chon, khong doi ngay bong da", () => {
  const iso = "2026-12-07T17:30:00Z"; // tran luc 17:30 UTC
  assert.equal(S.formatKickoff(iso, "UTC", "en"), "07/12 - 17:30");
  assert.equal(S.formatKickoff(iso, "Europe/Paris", "fr"), "07/12 - 18:30");
  assert.equal(S.formatKickoff(iso, "Asia/Ho_Chi_Minh", "vi"), "08/12 - 00:30");   // sang ngay 8/12 theo gio Viet Nam
  assert.equal(S.footballDayOf(iso), "2026-12-07");                         // nhung ngay bong da van la 7/12
  assert.equal(S.tzOffsetLabel("Europe/Paris", new Date("2026-12-07T12:00:00Z")), "UTC+1");
  assert.equal(S.tzOffsetLabel("UTC", new Date("2026-12-07T12:00:00Z")), "UTC");
  assert.match(S.tzOptionLabel("Asia/Ho_Chi_Minh", "en", new Date("2026-12-07T12:00:00Z")), /UTC\+7/);
});

test("dinh dang so: phan tram, keo, duong chap, Tai/Xiu, thieu thi hien dau gach", () => {
  assert.equal(S.pctText(45.04), "45%");
  assert.equal(S.pctText(0.452), "45%");
  assert.equal(S.pctText(null), "—");
  assert.equal(S.fmtOdd(0.987), "0.99");
  assert.equal(S.fmtOdd(undefined), "—");
  assert.equal(S.fmtHk(0.86), "1.86", "Chap / Tai-Xiu luu kieu HK, hien thap phan");
  assert.equal(S.fmtHk(1.04), "2.04"); assert.equal(S.fmtHk(null), "—"); assert.equal(S.fmtHk(undefined), "—");
  assert.equal(S.fmtLine(0.5), "+0.50");
  assert.equal(S.fmtLine(-1.25), "-1.25");
  assert.equal(S.fmtLine(null), "—");
});

test("Poisson hien thi: ti so kha nang nhat dung thu tu", () => {
  const top = S.topScorelines(1.5, 1.2, 5);
  assert.deepEqual(top.map((x: any) => x.score), ["1-1", "1-0", "2-1", "0-1", "2-0"]);
  assert.ok(top.every((x: any, i: number) => i === 0 || top[i - 1].p >= x.p));
  assert.ok(top.reduce((s: number, x: any) => s + x.p, 0) < 1);
});

const base = {
  match_id: "20261207_SERIE_A_venezia_sassuolo", kickoff_time_gmt7: "2026-12-07T17:30:00Z", league_name: "Serie A", league_code: "SERIE_A",
  home_team: "Venezia", away_team: "Sassuolo", match_title: "Venezia vs Sassuolo",
  poisson_home_win_prob: 23.4, poisson_draw_prob: 28.6, poisson_away_win_prob: 48.0,
  xg_home_baseline: 0.81, xg_away_baseline: 1.29, xg_source: "goals_based", h2h_history: null,
  handicap_opening: null, odds_home_opening: null, odds_away_opening: null, overunder_opening: null, odds_over_opening: null, odds_under_opening: null,
};

test("the tran: co xac suat, gio theo mui gio, dau gach khi chua co keo, khong chu 'undefined' hay 'null'", () => {
  const h = S.cardHtml(base, { lang: "en", tz: "Asia/Ho_Chi_Minh", pinned: false });
  assert.ok(h.includes("SERIE A") && h.includes("Venezia") && h.includes("Sassuolo"));
  assert.ok(h.includes("08/12 - 00:30"));
  assert.ok(!h.includes("23%"));   // the tran hien ty le 1X2 chau Au, khong hien % mo hinh
  assert.ok(h.includes('data-modal="h2h"') && h.includes('data-modal="xg"') && h.includes('data-modal="poisson"'));
  assert.ok(!/undefined|null|NaN/.test(h));
  assert.ok(!h.includes("pinned"));
  const x12 = S.cardHtml({ ...base, odds_1x2_home_opening: 1.59, odds_1x2_draw_opening: 4.17, odds_1x2_away_opening: 7.69 }, { lang: "vi", tz: "Asia/Ho_Chi_Minh", pinned: false });
  assert.ok(x12.includes("1.59") && x12.includes("4.17") && x12.includes("7.69") && x12.includes("Toàn Trận - 1X2") && x12.includes("(Châu Âu)"));
  const withOdds = S.cardHtml({ ...base, handicap_opening: 0.5, odds_home_opening: 0.98, odds_away_opening: 0.99, overunder_opening: 3, odds_over_opening: 0.94, odds_under_opening: 0.95 }, { lang: "vi", tz: "UTC", pinned: true });
  assert.ok(withOdds.includes("+0.50") && withOdds.includes("-0.50") && withOdds.includes("1.98") && withOdds.includes("1.99") && !withOdds.includes("0.98") && withOdds.includes("o3") && withOdds.includes("u3"));
  assert.ok(withOdds.includes("ĐÃ GHIM") && withOdds.includes('class="card pinned"'));
});

test("the tran thieu xac suat: bao thieu du lieu, khong hien so", () => {
  const h = S.cardHtml({ ...base, poisson_home_win_prob: null, poisson_draw_prob: null, poisson_away_win_prob: null }, { lang: "de", tz: "UTC", pinned: false });
  assert.ok(h.includes("Daten fehlen"));
  assert.ok(!h.includes("%</span>"));
});

test("chong chen ma HTML tu du lieu (XSS)", () => {
  const h = S.cardHtml({ ...base, home_team: '<img src=x onerror=alert(1)>', match_id: 'a"onclick="x' }, { lang: "en", tz: "UTC", pinned: false });
  assert.ok(!h.includes("<img"));
  assert.ok(h.includes("&lt;img"));
  assert.ok(!h.includes('onclick="x'));
  assert.equal(S.escapeHtml("<&>\"'"), "&lt;&amp;&gt;&quot;&#39;");
});

test("cua so phu: H2H trong, xG co nguon, Poisson co ti so; ngon ngu doi theo lua chon", () => {
  assert.ok(S.modalHtml("h2h", base, { lang: "en", tz: "UTC" }).includes("No head-to-head data yet."));
  assert.ok(S.modalHtml("h2h", base, { lang: "it", tz: "UTC" }).includes("Ancora nessun dato sugli scontri diretti."));
  const xg = S.modalHtml("xg", base, { lang: "es", tz: "UTC" });
  assert.ok(xg.includes("0.81") && xg.includes("1.29") && xg.includes("goles recientes"));
  const p = S.modalHtml("poisson", base, { lang: "fr", tz: "UTC" });
  assert.ok(p.includes("23%") && p.includes("Scores les plus probables") && p.includes("<b>"));
  const miss = S.modalHtml("poisson", { ...base, poisson_home_win_prob: null }, { lang: "en", tz: "UTC" });
  assert.ok(miss.includes("Data missing"));
  assert.match(S.modalHtml("h2h", { ...base, h2h_history: [] }, { lang: "vi", tz: "UTC" }), /Chưa có lịch sử đối đầu trong vòng 3 năm/);
  assert.doesNotMatch(S.modalHtml("h2h", { ...base, h2h_history: null }, { lang: "vi", tz: "UTC" }), /3 năm/);
  const h2h = S.modalHtml("h2h", { ...base, h2h_history: [{ date: "2025-10-01", home: "A", score: "2-1", away: "B" }, "x<y"] }, { lang: "en", tz: "UTC" });
  assert.ok((h2h.includes(">2025-10-01<") && h2h.includes(">A<") && h2h.includes(">2 - 1<") && h2h.includes(">B<")) && h2h.includes("x&lt;y"));
});

test("logo SopMaster: chu O la qua bong", () => {
  const l = S.logoHtml();
  assert.ok(l.startsWith("S<svg") && l.endsWith("pMaster") && l.includes('class="ball"'));
  assert.ok(l.includes('<image href="data:image/png;base64,iVBOR'), "qua bong la anh PNG nhung (nen trong suot)");
  assert.equal((l.match(/<svg/g) ?? []).length, 1);
});

test("GD2: cung bo cuc GD1 voi gia HIEN TAI; 3 nut cuoi la EV / Smart Money / Bay odds; khong con nut H2H/xG/Poisson", () => {
  const cur = { ...base, odds_1x2_home_current: 1.61, odds_1x2_draw_current: 4.1, odds_1x2_away_current: 7.4,
    handicap_current: 0.25, odds_home_current: 0.96, odds_away_current: 0.97, overunder_current: 2.75, odds_over_current: 0.91, odds_under_current: 0.99,
    expected_edge_current: 0.052, smart_money_signal: "[BIEN DONG] Nghieng ve khach", trap_odds_warning: "[BAY ODDS NHA CAI]",
    odds_cross_check_status: "KHOP", tracking_updated_at: "2026-12-07T15:05:00Z" };
  const h = S.trackCardHtml(cur, { lang: "vi", tz: "Asia/Ho_Chi_Minh", pinned: true });
  assert.ok(h.includes("1.61") && h.includes("4.10") && h.includes("7.40") && h.includes("+0.25") && h.includes("-0.25") && h.includes("1.96") && h.includes("1.97") && !h.includes("0.96") && h.includes("o2.75") && h.includes("u2.75"));
  assert.ok(h.includes("Toàn Trận - 1X2") && h.includes("(Châu Âu)") && h.includes("Cập nhật 22:05"));
  assert.ok(h.includes("Bẫy Odds") && !h.includes("+5.2%") && !h.includes("Nghiêng về khách") && !h.includes("Phát hiện bẫy") && h.includes("tone-bad"));
  assert.ok(h.includes('data-modal="ev"') && h.includes('data-modal="smart"') && h.includes('data-modal="trap"'));
  assert.ok(!h.includes('data-modal="h2h"') && !h.includes('data-modal="xg"') && !h.includes('data-modal="poisson"'));
  assert.ok(h.includes("ĐÃ GHIM") && h.includes("data-pin="));
  assert.ok(!h.includes("0.98"), "khong dung gia mo cua cua GD1");
  const none = S.trackCardHtml({ ...base, odds_home_opening: 0.98, handicap_opening: 0.5 }, { lang: "vi", tz: "Asia/Ho_Chi_Minh", pinned: false });
  assert.ok(!/undefined|null|NaN/.test(none) && !none.includes("0.98") && !none.includes("chv"));
  for (const k of ["ev", "smart", "trap"]) {
    const m = S.modalHtml(k, cur, { lang: "vi", tz: "Asia/Ho_Chi_Minh" });
    assert.ok(m.includes("bigv") && !/undefined|null|NaN/.test(m));
  }
  assert.ok(!S.modalHtml("smart", cur, { lang: "vi", tz: "UTC" }).includes("Đối chiếu nguồn"));
});

test("EV, Smart Money, bay odds: nhan dien chuoi tu GD2", () => {
  assert.deepEqual(S.evView(-0.031), { text: "-3.1%", tone: "muted" });
  assert.equal(S.evView(null).text, "—");
  assert.equal(S.smartMoneyView("[BIEN DONG] Nghieng ve nha", "vi").text, "Nghiêng về nhà");
  assert.equal(S.smartMoneyView("[THIEU DU LIEU - CAN BO SUNG THU CONG]", "vi").text, "Chưa có dữ liệu");
  assert.equal(S.trapView("Chua du 2 moc de so sanh", "vi").text, "Chưa đủ 2 mốc");
});


test("modal Phat goc: dong luu +1.25 (nha cua tren) hien Nha -1.25 / Khach +1.25 nhu keo chinh; Tai/Xiu khong co dau + (o10 / u10)", () => {
  const m = { ...base, corner_handicap_line: 1.25, corner_odds_home: 1.92, corner_odds_away: 1.9, corner_ou_line: 10, corner_odds_over: 1.8, corner_odds_under: 2 };
  const h = S.modalHtml("corner", m, { lang: "vi", tz: "UTC" });
  assert.ok(h.indexOf("-1.25") > -1 && h.indexOf("+1.25") > h.indexOf("-1.25"), h);
  assert.ok(h.includes("o10") && h.includes("u10") && !h.includes("+10.00"), h);
});
