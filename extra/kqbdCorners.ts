// KEO GOC TU DONG tu kqbd.mobi/keo-bong-da (trang tinh, khong can dang nhap). Chi co Chap goc + Tai/Xiu goc CA TRAN; trang khong co keo the.
// Cau truc 1 tran trong van ban trang:  DD/MM HH:MM <doi nha> <doi khach> <Chap> <Tai/Xiu> <1x2> <hiep 1 ...> [Keo goc Keo goc Tai xiu goc <Chap goc> <Tai/Xiu goc>]
//   - Gio la GMT+7 (gio Viet Nam). Gia viet kieu HK (0.86) -> thap phan = 1 + gia (1.86).
//   - Tai/Xiu goc: `dong gia_tai u gia_xiu`. Chap goc co the vang (chi co Tai/Xiu).
//   - Chap goc 3 o: dong dung TRUOC gia dau  => doi NHA cho chap (vd `1 0.86 0.96`); dong nam GIUA hai gia => doi KHACH cho chap (vd `0.88 0.5 0.94`).
// Khong doan: o nao khong doc duoc hoac mo ho thi bo va ghi vao `problems`; trang loi/qua ngan thi nem loi de ben goi bo qua.
import type { ExtraLine } from "./extraOdds.ts";

export const KQBD_URL = "https://kqbd.mobi/keo-bong-da";
export const KQBD_BOOKMAKER = "kqbd.mobi";
/** Trang tung giai: doc them khi trang tong khong co keo goc cua tran. */
export const KQBD_LEAGUE_URLS: Record<string, string> = Object.fromEntries(Object.entries({
  EPL: "ngoai-hang-anh", LALIGA: "la-liga", SERIE_A: "serie-a", BUNDESLIGA: "bundesliga", LIGUE_1: "ligue-1",
  C1: "cup-c1-chau-au", C2: "cup-c2-chau-au", C3: "cup-c3-chau-au",
}).map(([k, v]) => [k, `${KQBD_URL}/${v}`]));
const LABEL = "Kèo góc Kèo góc Tài xỉu góc";

export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .normalize("NFC").replace(/\s+/g, " ").trim();
}

export interface KqbdRow { date: string; time: string; head: string[]; corners: ExtraLine[]; problems: string[] }

const isLineTok = (s: string): boolean => /^\d+(\.5)?$/.test(s) || /^\d+(\.5)?\/\d+(\.5)?$/.test(s);
const isPriceTok = (s: string): boolean => /^\d+(\.\d+)?$/.test(s) && Number(s) >= 0.6 && Number(s) <= 1.4;
function lineValue(s: string): number | null {
  const m = /^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(s);
  if (!m) return null;
  if (m[2] === undefined) return Number(m[1]);
  const a = Number(m[1]), b = Number(m[2]);
  return Math.abs(b - a - 0.5) < 1e-9 ? (a + b) / 2 : null;
}
const dec = (hk: string): number => Math.round((1 + Number(hk)) * 1000) / 1000;
const marginOk = (a: number, b: number): boolean => { const m = 1 / a + 1 / b; return m >= 0.97 && m <= 1.12; };

export function parseCornerTail(tok: string[]): { lines: ExtraLine[]; problems: string[] } {
  const lines: ExtraLine[] = [], problems: string[] = [];
  let ouAt = -1;
  if (tok[2] === "u") ouAt = 0;                       // chi co Tai/Xiu goc
  else if (tok[5] === "u") {                          // Chap goc (3 o) roi Tai/Xiu goc
    ouAt = 3;
    const t: [string, string, string] = [tok[0], tok[1], tok[2]];
    const A = isLineTok(t[0]) && isPriceTok(t[1]) && isPriceTok(t[2]);   // dong dung truoc: nha cho chap
    const B = isLineTok(t[1]) && isPriceTok(t[0]) && isPriceTok(t[2]);   // dong o giua: khach cho chap
    if (A === B) problems.push(`chap goc mo ho hoac khong doc duoc: ${t.join(" ")}`);
    else {
      const v = lineValue(A ? t[0] : t[1]);
      const home = dec(A ? t[1] : t[0]), away = dec(t[2]);
      if (v === null) problems.push(`dong chap goc sai: ${t.join(" ")}`);
      else if (!marginOk(home, away)) problems.push(`chap goc sai bien loi nhuan: ${t.join(" ")}`);
      else lines.push({ kind: "CORNER", market: "AH", line: A ? (v === 0 ? 0 : -v) : v, a: home, b: away, bookmaker: KQBD_BOOKMAKER });
    }
  } else { problems.push(`khong nhan dang duoc cum keo goc: ${tok.slice(0, 7).join(" ")}`); return { lines, problems }; }
  const o = tok.slice(ouAt, ouAt + 4);
  const ln = lineValue(o[0] ?? "");
  if (ln === null || !(ln > 0) || o[2] !== "u" || !/^\d+(\.\d+)?$/.test(o[1] ?? "") || !/^\d+(\.\d+)?$/.test(o[3] ?? "")) problems.push(`tai xiu goc khong doc duoc: ${o.join(" ")}`);
  else {
    const over = dec(o[1]), under = dec(o[3]);
    if (!marginOk(over, under)) problems.push(`tai xiu goc sai bien loi nhuan: ${o.join(" ")}`);
    else lines.push({ kind: "CORNER", market: "OU", line: ln, a: over, b: under, bookmaker: KQBD_BOOKMAKER });
  }
  return { lines, problems };
}

/** Tach tung tran theo moc `DD/MM HH:MM`; moi tran lay phan keo goc (neu co). */
export function parseKqbdText(text: string): KqbdRow[] {
  const t = text.normalize("NFC");
  const re = /(?:^|\s)(\d{2}\/\d{2}) (\d{2}:\d{2})\s/g;
  const marks: { date: string; time: string; start: number; end: number }[] = [];
  for (let m = re.exec(t); m; m = re.exec(t)) marks.push({ date: m[1], time: m[2], start: m.index, end: m.index + m[0].length });
  return marks.map((mk, i) => {
    const chunk = t.slice(mk.end, i + 1 < marks.length ? marks[i + 1].start : t.length);
    const at = chunk.indexOf(LABEL);
    const head = chunk.split(" ").slice(0, 12);
    if (at < 0) return { date: mk.date, time: mk.time, head, corners: [], problems: [] };
    const r = parseCornerTail(chunk.slice(at + LABEL.length).trim().split(" ").slice(0, 8));
    return { date: mk.date, time: mk.time, head, corners: r.lines, problems: r.problems };
  });
}

export interface KqbdPage { rows: KqbdRow[]; fetchedChars: number }
/** Tai trang va doc. Loi mang / trang qua ngan / khong tran nao -> nem loi (ben goi bo qua goc, khong dien gia). */
export async function fetchKqbdRows(fetchImpl: typeof fetch = fetch, url = KQBD_URL): Promise<KqbdPage> {
  const res = await fetchImpl(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; sop-app)", accept: "text/html" } });
  if (!res.ok) throw new Error(`kqbd.mobi HTTP ${res.status}`);
  const text = htmlToText(await res.text());
  if (text.length < 2000) throw new Error("kqbd.mobi tra trang qua ngan (co the bi chan)");
  const rows = parseKqbdText(text);
  if (rows.length === 0) throw new Error("kqbd.mobi: khong thay tran nao (doi cau truc trang?)");
  return { rows, fetchedChars: text.length };
}

// ---------------------------------------------------------------- ghep voi tran cua du an
const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const STOP = new Set(["fc", "afc", "cf", "sc", "ac", "as", "ud", "cd", "sv", "fk", "nk", "kf", "us", "rc", "rcd", "the"]);
const toks = (s: string): string[] => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
const distinct = (s: string): string[] => { const t = toks(s); const d = t.filter((x) => !STOP.has(x)); return d.length ? d : t; };

/** Ngay/gio GMT+7 dang `DD/MM` va `HH:MM` tu moc UTC. */
export function gmt7Parts(utc: Date): { date: string; time: string } {
  const d = new Date(utc.getTime() + 7 * 3600_000), p = (n: number) => String(n).padStart(2, "0");
  return { date: `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`, time: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` };
}

/** Tim dong cua tran: trung gio GMT+7, du tu dac trung cua CA HAI doi (chap nhan nhieu ten: alt), doi nha dung truoc doi khach. */
export function findKqbdRow(rows: KqbdRow[], i: { kickoffUtc: Date; home: string[]; away: string[] }): KqbdRow | null {
  const { date, time } = gmt7Parts(i.kickoffUtc);
  const pos = (head: string[], names: string[]): number => {
    let best = -1;
    for (const n of names) {
      const need = distinct(n);
      const idx = need.map((w) => head.indexOf(w));
      if (need.length && idx.every((x) => x >= 0)) { const p = Math.min(...idx); if (best < 0 || p < best) best = p; }
    }
    return best;
  };
  const hits = rows.filter((r) => {
    if (r.date !== date || r.time !== time) return false;
    const head = r.head.flatMap((w) => toks(w));
    const ph = pos(head, i.home), pa = pos(head, i.away);
    return ph >= 0 && pa >= 0 && ph < pa;
  });
  return hits.length === 1 ? hits[0] : null;   // 0 hoac >1: khong chac thi bo
}

export function kqbdCornersFor(rows: KqbdRow[], i: { kickoffUtc: Date; home: string[]; away: string[] }): { lines: ExtraLine[]; why: string[] } {
  const r = findKqbdRow(rows, i);
  if (!r) return { lines: [], why: ["khong tim thay tran tren kqbd.mobi (hoac trung/mo ho)"] };
  if (r.corners.length === 0) return { lines: [], why: r.problems.length ? r.problems : ["tran chua co keo goc"] };
  return { lines: r.corners, why: r.problems };
}
