// Doc gia goc/the do chinh chu dan tu SBOBET / Saba (hoac nha cai khac). Khong doan: dong khong doc duoc thi bao loi, khong dien thay.
// Dinh dang moi dong:  <loai> <thi truong> <dong> <gia1> <gia2> [ten nha cai]
//   loai: goc | the        thi truong: chap | tx (tai xiu)
//   dong: 9.5 | 9/9.5 | -0.5/1 ... (kieu nha cai hien thi). CHAP: so DUONG = NHA CHAP (giong SBOBET va bongdaInfo), so AM = nha duoc chap.
//   gia: kieu HK/Malay (0.90) hoac thap phan (1.90). Tu nhan dang bang bien loi nhuan 1/a+1/b trong 0.97..1.12 (giong bongdaFeed).
//   Tai/Xiu: gia1 = Tai, gia2 = Xiu. Chap: gia1 = Nha, gia2 = Khach.
// Vi du:  goc tx 9/9.5 0.88 0.98   |   goc chap 0.5 0.92 0.94   |   the tx 4.5 1.90 1.90 Saba
import { malayToDecimal, parseAsianLine } from "../src/providers/bongdaInfo.ts";

export type Kind = "CORNER" | "CARD";
export interface ExtraLine {
  kind: Kind; market: "AH" | "OU";
  line: number;                 // AH: theo doi NHA (am = nha chap), cung quy uoc engine. OU: tong
  a: number; b: number;         // thap phan. AH: a = nha, b = khach. OU: a = Tai, b = Xiu
  bookmaker: string;
}
export interface ParseReport { lines: ExtraLine[]; errors: { text: string; why: string }[] }

const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const RE = /^(goc|corners?|the|cards?)\s+(chap|ah|hdp|tx|t\/x|tai\s*xiu|ou)\s+([+-]?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)(?:\s+(.+))?$/;
const inMargin = (a: number, b: number): boolean => { const m = 1 / a + 1 / b; return m >= 0.97 && m <= 1.12; };

/** Cap gia -> thap phan. Thu HK/Malay truoc (nhu bongdaFeed), khong khop bien thi thu thap phan san. null neu khong cap nao hop ly. */
export function pairToDecimal(a: number, b: number): [number, number] | null {
  const hk = (x: number): number | null => malayToDecimal(x);
  const tries: [number | null, number | null][] = [[hk(a), hk(b)], [a, b]];
  for (const [x, y] of tries) if (x !== null && y !== null && x > 1 && y > 1 && inMargin(x, y)) return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
  return null;
}

export function parseExtraOddsText(text: string, defaultBookmaker = "SBOBET"): ParseReport {
  const rep: ParseReport = { lines: [], errors: [] };
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.trim();
    if (!t || t.startsWith("#")) continue;
    const m = RE.exec(fold(t).replace(/\s+/g, " "));
    if (!m) { rep.errors.push({ text: t, why: "khong dung dinh dang: <goc|the> <chap|tx> <dong> <gia1> <gia2>" }); continue; }
    const kind: Kind = m[1].startsWith("goc") || m[1].startsWith("corner") ? "CORNER" : "CARD";
    const market: "AH" | "OU" = /^(chap|ah|hdp)$/.test(m[2]) ? "AH" : "OU";
    const ln = parseAsianLine(m[3]);
    if (ln === null) { rep.errors.push({ text: t, why: "khong doc duoc dong" }); continue; }
    if (market === "OU" && !(ln > 0)) { rep.errors.push({ text: t, why: "dong Tai/Xiu phai > 0" }); continue; }
    if (market === "AH" && Math.abs(ln) > 8) { rep.errors.push({ text: t, why: "dong chap ngoai khoang hop ly" }); continue; }
    const px = pairToDecimal(Number(m[4]), Number(m[5]));
    if (!px) { rep.errors.push({ text: t, why: "cap gia khong khop bien loi nhuan (HK hay thap phan deu khong hop ly)" }); continue; }
    // Chap hien thi theo nha cho chap (+) -> engine: am = nha chap.
    const line = market === "AH" ? (ln === 0 ? 0 : -ln) : ln;
    const bookmaker = (m[6] ?? "").trim() ? t.split(/\s+/).slice(-1)[0] : defaultBookmaker;
    rep.lines.push({ kind, market, line, a: px[0], b: px[1], bookmaker });
  }
  return rep;
}
