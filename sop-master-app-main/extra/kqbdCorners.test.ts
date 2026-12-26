import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchKqbdRows, findKqbdRow, gmt7Parts, htmlToText, kqbdCornersFor, parseCornerTail, parseKqbdText } from "./kqbdCorners.ts";

// Trich tu ban that cua kqbd.mobi/keo-bong-da (19/12/2026 07:15 UTC+7), kem tieu de giai chen giua.
const FIX = [
  "Hôm nay Trực tuyến Ngày mai Giờ Trận đấu Cả trận Kèo chấp Tài xỉu 1x2 Hiệp 1 Kèo chấp Tài xỉu 1x2",
  "Ngoại Hạng Anh 19/12 19:30 Brentford Newcastle United 0.5 0.96 0.94 3 0.91 u 0.94 1.95 3.55 3.60 0/0.5 1.01 0.87 1/1.5 0.98 u 0.83 2.41 2.38 3.8 Kèo góc Kèo góc Tài xỉu góc 1 0.86 0.96 10 0.88 u 0.92",
  "La Liga 20/12 00:30 Osasuna Villarreal 0.98 0/0.5 0.92 2.5/3 0.93 u 0.93 3.15 3.65 2.19 0 1.17 0.73 1 0.72 u 1.19 3.75 2.2 2.78 Kèo góc Kèo góc Tài xỉu góc 0.88 0.5 0.94 10 0.93 u 0.87",
  "Serie A 20/12 00:00 AC Milan Como 0 0.84 1.06 2.5/3 1.04 u 0.84 2.50 3.20 2.70 0 0.89 0.99 1 0.78 u 1.11 3 2.08 3.05 Kèo góc Kèo góc Tài xỉu góc 0 0.94 0.88 8.5 0.79 u 1.01",
  "Cúp Quốc Gia Pháp 19/12 19:00 Les Ulis St Ouen Aumone 0.76 0.5 0.94 2.5 0.98 u 0.83 2.91 3.13 1.94 0.65 0/0.5 1.20 1 0.90 u 0.90 4.1 2.06 2.63 Kèo góc Kèo góc Tài xỉu góc 9 0.85 u 0.95",
  "19/12 21:30 St Pryve St Hilaire Orleans US 45 0.88 1 0.93 2.5 0.88 u 0.93 5.60 3.85 1.55 0.73 0.5 1.08 1 0.80 u 1.00 5.8 2.13 2.17 Kèo góc Kèo góc Tài xỉu góc 9 0.83 u 0.98",
  "Hạng 2 Anh 19/12 22:00 Grimsby Town Barnet 0/0.5 0.85 1.00 3 0.88 u 0.89 2.00 3.70 2.99 0/0.5 1.16 0.64 1/1.5 0.96 u 0.82 2.65 2.4 3.5 Kèo góc Kèo góc Tài xỉu góc 0.8 0.5 1 10.5 0.952 u 0.806",
  "19/12 22:00 Swindon Town Tranmere Rovers 0 1.03 0.83 2.5 0.60 u 1.20 2.52 3.50 2.39 0 0.98 0.83 1/1.5 1.08 u 0.70 3.25 2.35 2.95 Kèo góc Kèo góc Tài xỉu góc 0.5 1 0.8 11 1 u 0.8",
  "Hạng nhất Việt Nam 19/12 15:30 Đồng Tâm Long An Becamex Bình Dương 0.93 0.5/1 0.88 2.5 0.93 u 0.88 4.33 3.60 1.65 6.2 2.12 2.11",
  "Bundesliga 19/12 21:30 Augsburg SC Paderborn 07 1 0.93 0.95 3.5 0.95 u 0.90 1.60 4.75 4.65 0.5 1.08 0.80 1.5 1.06 u 0.82 2.1 2.75 4.6 Kèo góc Kèo góc Tài xỉu góc 1.5 0.826 0.952 10 0.877 u 0.934 Cập nhật: 19/12/2026 07:15:06",
].join(" ");

const rows = parseKqbdText(FIX);
const at = (date: string, time: string, key: string) => rows.find((r) => r.date === date && r.time === time && r.head.join(" ").includes(key))!;
const utc = (day: number, h: number, m: number) => new Date(Date.UTC(2026, 11, day, h, m) - 7 * 3600_000);   // gio GMT+7 -> UTC

test("tach dung so tran, moc gio, va tran khong co keo goc", () => {
  assert.equal(rows.length, 9);
  assert.equal(at("19/12", "15:30", "Becamex").corners.length, 0);
  assert.deepEqual(gmt7Parts(new Date("2026-12-19T12:30:00Z")), { date: "19/12", time: "19:30" });
});

test("Chap goc: dong dung truoc = nha cho chap (am), dong o giua = khach cho chap (duong), gia HK -> thap phan", () => {
  const b = at("19/12", "19:30", "Brentford").corners;
  assert.deepEqual(b.map((l) => [l.market, l.line, l.a, l.b]), [["AH", -1, 1.86, 1.96], ["OU", 10, 1.88, 1.92]]);
  const o = at("20/12", "00:30", "Osasuna").corners;
  assert.deepEqual(o.map((l) => [l.market, l.line, l.a, l.b]), [["AH", 0.5, 1.88, 1.94], ["OU", 10, 1.93, 1.87]]);
  const m = at("20/12", "00:00", "Milan").corners;
  assert.deepEqual(m.map((l) => [l.market, l.line, l.a, l.b]), [["AH", 0, 1.94, 1.88], ["OU", 8.5, 1.79, 2.01]]);
});

test("Truong hop gia 1.00 / 0.5 de nham: Grimsby (0.8 0.5 1) va Swindon (0.5 1 0.8)", () => {
  const g = at("19/12", "22:00", "Grimsby").corners;
  assert.deepEqual(g.map((l) => [l.market, l.line, l.a, l.b]), [["AH", 0.5, 1.8, 2], ["OU", 10.5, 1.952, 1.806]]);
  const s = at("19/12", "22:00", "Swindon").corners;
  assert.deepEqual(s.map((l) => [l.market, l.line, l.a, l.b]), [["AH", -0.5, 2, 1.8], ["OU", 11, 2, 1.8]]);
});

test("Chi co Tai/Xiu goc (khong co Chap goc); ten doi co so cuoi khong lam hong", () => {
  assert.deepEqual(at("19/12", "19:00", "Les Ulis").corners.map((l) => [l.market, l.line, l.a, l.b]), [["OU", 9, 1.85, 1.95]]);
  assert.deepEqual(at("19/12", "21:30", "Orleans").corners.map((l) => [l.market, l.line]), [["OU", 9]]);
  assert.equal(at("19/12", "21:30", "Augsburg").corners.length, 2);
});

test("Khong doan: cum mo ho / sai bien loi nhuan duoc ghi vao problems, khong ra dong gia", () => {
  const amb = parseCornerTail("1 1 0.8 10 0.9 u 0.9 x".split(" "));
  assert.equal(amb.lines.length, 1); assert.equal(amb.lines[0].market, "OU"); assert.match(amb.problems[0], /mo ho/);
  const bad = parseCornerTail("9 0.2 u 0.3".split(" "));
  assert.equal(bad.lines.length, 0); assert.match(bad.problems[0], /bien loi nhuan/);
  assert.match(parseCornerTail("abc def".split(" ")).problems[0], /khong nhan dang/);
});

test("Ghep tran: gio GMT+7 + ten ca hai doi (nhieu ten), nha truoc khach; sai gio/dao doi/mo ho thi null", () => {
  const r1 = kqbdCornersFor(rows, { kickoffUtc: utc(19, 19, 30), home: ["Brentford"], away: ["Newcastle", "Newcastle United"] });
  assert.equal(r1.lines.length, 2);
  assert.ok(findKqbdRow(rows, { kickoffUtc: utc(19, 21, 30), home: ["St Pryve St Hilaire"], away: ["Orleans US"] }));
  assert.ok(findKqbdRow(rows, { kickoffUtc: utc(19, 21, 30), home: ["Augsburg"], away: ["Paderborn"] }));
  assert.equal(findKqbdRow(rows, { kickoffUtc: utc(19, 19, 0), home: ["Brentford"], away: ["Newcastle"] }), null, "sai gio");
  assert.equal(findKqbdRow(rows, { kickoffUtc: utc(19, 19, 30), home: ["Newcastle"], away: ["Brentford"] }), null, "dao doi");
  assert.equal(findKqbdRow(rows, { kickoffUtc: utc(19, 22, 0), home: ["Town"], away: ["Rovers", "Barnet"] }), null, "mo ho: 2 tran cung gio khop thi khong chon bua");
  assert.ok(findKqbdRow(rows, { kickoffUtc: utc(19, 22, 0), home: ["Town"], away: ["Rovers"] }), "chi 1 tran khop thi nhan");
  assert.match(kqbdCornersFor(rows, { kickoffUtc: utc(19, 15, 30), home: ["Dong Tam Long An"], away: ["Becamex Binh Duong"] }).why[0], /chua co keo goc/);
  assert.match(kqbdCornersFor(rows, { kickoffUtc: utc(19, 19, 30), home: ["Chelsea"], away: ["Arsenal"] }).why[0], /khong tim thay/);
});

test("Tai trang: HTML -> van ban -> tran; loi HTTP / trang ngan / khong tran deu nem loi", async () => {
  const html = `<html><head><style>x{}</style><script>var a=1</script></head><body><table>` +
    FIX.split(/(?= \d{2}\/\d{2} \d{2}:\d{2} )/).map((s) => `<tr><td>${s.replace(/ /g, "</td><td>")}</td></tr>`).join("") + `</table>${"<p>noi dung khac</p>".repeat(400)}</body></html>`;
  const ok = await fetchKqbdRows((async () => new Response(html, { status: 200 })) as never);
  assert.ok(ok.rows.some((r) => r.corners.length === 2));
  assert.ok(htmlToText("<td>a</td><td>b&amp;c</td>").includes("a b&c"));
  await assert.rejects(fetchKqbdRows((async () => new Response("", { status: 503 })) as never), /HTTP 503/);
  await assert.rejects(fetchKqbdRows((async () => new Response("<p>nho</p>", { status: 200 })) as never), /qua ngan/);
  await assert.rejects(fetchKqbdRows((async () => new Response("<p>" + "chu ".repeat(1000) + "</p>", { status: 200 })) as never), /khong thay tran nao/);
});
