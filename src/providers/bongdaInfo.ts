// BongdaInfo (bongdainfox.tv): cong keo song song voi ESPN (OddsFeed), kiem chung tren HTML va man hinh THAT (14/12/2026).
// 1) Trang /ty-le-chau-au/: moi tran 2 dong <tr id='tr_N'> (kèo sớm) va <tr id="tr2_N"> (trực tuyến), 1X2 thap phan trong data-o, gio trong
//    <script>showtime(Y,M0,D,h,m,s)</script> (THANG TINH TU 0). Gio showtime la UTC: tran La Liga Espanyol-Celta, trang chi tiet ghi 20:00 (UTC),
//    danh sach hien 03:00 15/12 (GMT+7). Cung la ban cua bo cuc "KEO SOM / TRUC TUYEN" tren trang chi tiet (som truoc, truc tuyen sau).
// 2) Trang chi tiet ty le keo (SBOBET): HDP, T/X, 1x2 moi dong 6 so: [som: a line b] [truc tuyen: a line b]. Gia chap/tai-xiu viet kieu Malay/HK:
//    duong x -> thap phan 1+x, am x -> 1+1/|x| (kiem bang bien loi nhuan 2-4% cua SBOBET). Chap hien thi theo DOI NHA: so duong = nha cho chap.
//    URL va HTML trang nay CHUA thay truc tiep (chi thay man hinh): bo doc theo van ban nhin thay; sai bo cuc => [] roi dung kèo 1X2 cua trang danh sach.
import type { BookOdds, LeagueCode } from "./types.ts";
import { ProviderError } from "./types.ts";
import type { EspnEvent } from "./espnOdds.ts";
import { bookFromRunOdds, feedTimeToIso, loadFeedEvents, type FeedTrace } from "./bongdaFeed.ts";
import { sameClub } from "./nameMatch.ts";

export const BONGDAINFO_URL = "https://bongdainfox.tv/ty-le-chau-au/";
const LIST_PATH = "/ty-le-chau-au/";

/** Danh sach tran de thu, theo thu tu uu tien: BONGDAINFO_URLS (cach nhau dau phay) roi BONGDAINFO_URL, khong co thi mac dinh.
 *  Moi muc co the la ca duong dan day du hoac chi ten mien (https://ten-mien-moi.tv) - thieu duong dan thi tu them /ty-le-chau-au/. */
export function bongdaUrls(env: { BONGDAINFO_URL?: string; BONGDAINFO_URLS?: string }): string[] {
  const raw = [...(env.BONGDAINFO_URLS ?? "").split(","), env.BONGDAINFO_URL ?? ""].map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const r of raw) {
    try { const u = new URL(/^https?:\/\//i.test(r) ? r : `https://${r}`); if (u.pathname === "/" || u.pathname === "") u.pathname = LIST_PATH; const h = u.href; if (!out.includes(h)) out.push(h); } catch { /* bo qua muc sai dinh dang */ }
  }
  return out.length ? out : [BONGDAINFO_URL];
}

/** Link chi tiet kèo: lay tu link THAT cua hang (match/1x2-ID), doi 1x2- thanh odd-; khong tu ghep ten mien. */
export const oddsUrlFromLink = (link: string): string => link.replace(/\/1x2-(\d+)/, "/odd-$1");

const decode = (t: string): string => t.replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** "0" -> 0, "0.5" -> 0.5, "0/0.5" -> 0.25, "-0.5/1" -> -0.75, "2/2.5" -> 2.25. */
export function parseAsianLine(s: string): number | null {
  const t = s.trim().replace(/\s+/g, "");
  const m = /^([+-]?)(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(t);
  if (!m) return null;
  const a = Number(m[2]), b = m[3] === undefined ? a : Number(m[3]);
  const v = (a + b) / 2;
  return m[1] === "-" ? -v : v;
}

/** Gia kieu Malay/HK cua chau A: 0.83 -> 1.83 ; -0.93 -> 2.075. */
export function malayToDecimal(x: number): number | null {
  if (!Number.isFinite(x) || x === 0) return null;
  return x > 0 ? 1 + x : 1 + 1 / Math.abs(x);
}

/** 3 so data-o dau tien cua mot dong -> 1X2 neu hop le (1.01..50, hoa >= 1.5). */
function x12Of(rowHtml: string): { home: number; draw: number; away: number } | null {
  const v = [...rowHtml.matchAll(/name=['"]oddsData['"][^>]*?data-o=['"]([\d.]+)['"]|data-o=['"]([\d.]+)['"][^>]*?name=['"]oddsData['"]/g)].map((m) => Number(m[1] ?? m[2])).slice(0, 3);
  if (v.length < 3 || v.some((x) => !Number.isFinite(x) || x < 1.01 || x > 50) || v[1] < 1.5) return null;
  return { home: v[0], draw: v[1], away: v[2] };
}

/** Trang danh sach. utcOffsetHours: mui gio cua showtime (mac dinh 0 = UTC, da doi chieu bang trang chi tiet). Dong thieu gio/doi/1X2 hop le thi bo. */
export function parseBongdaInfoHtml(html: string, utcOffsetHours = 0): EspnEvent[] {
  const rows = new Map<string, { first?: string; second?: string }>();
  for (const chunk of html.split(/<tr\b/i).slice(1)) {
    const id = /^[^>]*\bid=['"]tr(2?)_(\d+)['"]/i.exec(chunk);
    if (!id) continue;
    const e = rows.get(id[2]) ?? {};
    if (id[1] === "2") e.second = chunk; else e.first = chunk;
    rows.set(id[2], e);
  }
  const out: EspnEvent[] = [];
  for (const [n, r] of rows) {
    if (!r.first) continue;
    const t = /showtime\(\s*(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})/.exec(r.first);
    const teams = [...r.first.matchAll(/class=["']team["'][^>]*>\s*<a[^>]*>([^<]+)<\/a>/gi)].map((m) => decode(m[1]));
    if (!t || teams.length < 2) continue;
    const ko = Date.UTC(+t[1], +t[2], +t[3], +t[4] - utcOffsetHours, +t[5]);   // thang cua showtime tinh tu 0 (JS Date)
    const x12 = (r.second ? x12Of(r.second) : null) ?? x12Of(r.first);        // dong 2 = truc tuyen
    if (!x12 || !Number.isFinite(ko)) continue;
    const link = /match\/1x2-(\d+)/.exec(r.first);
    const href = /href=['"]([^'"]*match\/1x2-\d+[^'"]*)['"]/i.exec(r.first)?.[1];
    const leagueId = /\bleagueid=['"](\d+)['"]/i.exec(r.first)?.[1];
    const label = /class=['"][^'"]*black-down[^'"]*['"][^>]*>\s*<a[^>]*>([^<]*)<\/a>/i.exec(r.first)?.[1];
    out.push({ id: `bdi:${link ? link[1] : n}`, homeName: teams[0], awayName: teams[1], kickoffUtc: new Date(ko).toISOString(), books: [{ name: "BongdaInfo", x12, ah: [], ou: [] }],
      ...(leagueId ? { leagueId } : {}), ...(label ? { leagueLabel: decode(label) } : {}), ...(href ? { detailUrl: href } : {}) });
  }
  return out;
}

const N = String.raw`-?\d+(?:\.\d+)?`, LINE = String.raw`[-+]?\d+(?:\.\d+)?(?:\/[-+]?\d+(?:\.\d+)?)?`;
const margin = (a: number, b: number): boolean => { const m = 1 / a + 1 / b; return m >= 0.97 && m <= 1.12; };

/** Trang chi tiet ty le keo (SBOBET): lay cot TRUC TUYEN cua HDP, T/X, 1x2. Khong tim thay / sai bien loi nhuan thi bo thi truong do. */
export function parseBongdaMatchPage(html: string): BookOdds | null {
  const text = decode(html
    .replace(/<script[^>]*>\s*document\.write\(\s*[\w.]+\(\s*[^,()]+,\s*(-?[\d.]+)[^)]*\)\s*\)\s*;?\s*<\/script>/gi, " $1 ")   // gia viet bang script: lay tham so so
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "));
  const book: BookOdds = { name: "SBOBET (BongdaInfo)", ah: [], ou: [] };
  const hdp = new RegExp(String.raw`\bHDP\s+(${N})\s+(${LINE})\s+(${N})\s+(${N})\s+(${LINE})\s+(${N})`).exec(text);
  if (hdp) {
    const line = parseAsianLine(hdp[5]), h = malayToDecimal(Number(hdp[4])), a = malayToDecimal(Number(hdp[6]));
    if (line !== null && h && a && margin(h, a)) book.ah.push({ line: line === 0 ? 0 : -line, home: h, away: a });   // chap hien thi: duong = nha cho chap; BookOdds: am = nha chap
  }
  const tx = new RegExp(String.raw`\bT\/X\s+(${N})\s+(${LINE})\s+(${N})\s+(${N})\s+(${LINE})\s+(${N})`).exec(text);
  if (tx) {
    const line = parseAsianLine(tx[5]), o = malayToDecimal(Number(tx[4])), u = malayToDecimal(Number(tx[6]));
    if (line !== null && line > 0 && o && u && margin(o, u)) book.ou.push({ line, over: o, under: u });
  }
  const x = new RegExp(String.raw`\b1x2\s+(${N})\s+(${N})\s+(${N})\s+(${N})\s+(${N})\s+(${N})`, "i").exec(text);
  if (x) { const [h, d, a] = [Number(x[4]), Number(x[5]), Number(x[6])]; if ([h, d, a].every((v) => v >= 1.01 && v <= 50) && d >= 1.5) book.x12 = { home: h, draw: d, away: a }; }
  // Cot dau (mo keo) cua cung dong.
  const open: NonNullable<BookOdds["open"]> = { ah: [], ou: [] };
  if (hdp) { const l = parseAsianLine(hdp[2]), h = malayToDecimal(Number(hdp[1])), a = malayToDecimal(Number(hdp[3])); if (l !== null && h && a && margin(h, a)) open.ah.push({ line: l === 0 ? 0 : -l, home: h, away: a }); }
  if (tx) { const l = parseAsianLine(tx[2]), o = malayToDecimal(Number(tx[1])), u = malayToDecimal(Number(tx[3])); if (l !== null && l > 0 && o && u && margin(o, u)) open.ou.push({ line: l, over: o, under: u }); }
  if (x) { const [h, d, a] = [Number(x[1]), Number(x[2]), Number(x[3])]; if ([h, d, a].every((v) => v >= 1.01 && v <= 50) && d >= 1.5) open.x12 = { home: h, draw: d, away: a }; }
  if (open.x12 || open.ah.length || open.ou.length) book.open = open;
  return book.ah.length || book.ou.length || book.x12 ? book : null;
}

const HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml", "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.5",
};
/** Trang chi tiet ty le keo: https://bongdainfox.tv/match/odd-ID/ (ID lay tu link 'match/1x2-ID' cua danh sach). */
export const ODDS_PAGE_PATHS = ["odd"] as const;   // XAC NHAN tren may chu that 14/12/2026: match/odd-ID tra HTTP 200; match/odds-ID tra 522

/** OddsFeed: 1 lan tai trang danh sach / lan chay (cache). Trang khong chia theo giai nen moi giai nhan cung danh sach; khop theo ten doi + gio da. */
export class BongdaInfo {
  readonly name = "bongdainfo";
  private cache: Promise<EspnEvent[]> | null = null;
  private details = new Map<string, Promise<BookOdds[]>>();
  /** Bat kenh feed that (sources.ts bat mac dinh, BONGDAINFO_FEED=0 de tat); test cu dung HTML nen mac dinh tat o day. */
  useFeed = false;
  private trace: FeedTrace | null = null;
  private feedError = "";
  private fetchImpl: typeof fetch; private urls: string[]; private sleep: (ms: number) => Promise<void>; private offset: number;
  /** Tên miền đã đọc được (sau chuyển hướng); dùng làm gốc khi một hàng không có link chi tiết. */
  private origin: string;
  constructor(fetchImpl: typeof fetch = fetch.bind(globalThis), url: string | string[] = BONGDAINFO_URL, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)), utcOffsetHours = 0) {
    this.fetchImpl = fetchImpl; this.urls = (Array.isArray(url) ? url : [url]).filter(Boolean); this.sleep = sleep; this.offset = utcOffsetHours;
    if (!this.urls.length) this.urls = [BONGDAINFO_URL];
    this.origin = new URL(this.urls[0]).origin;
  }
  /** Tai mot trang; fetch tu theo chuyen huong. Tra ve ca URL cuoi cung (sau chuyen huong) de biet ten mien that. */
  private async getText(url: string): Promise<{ text: string; finalUrl: string } | null> {
    let last = "";
    for (let i = 0; i < 3; i++) {
      try {
        const r = await this.fetchImpl(url, { headers: HEADERS, redirect: "follow", signal: AbortSignal.timeout(12000) });
        if (r.status === 404) return null;
        if (r.status === 429 || r.status >= 500) { last = String(r.status); await this.sleep(1500 * (i + 1)); continue; }
        if (!r.ok) throw new ProviderError("livescore", "http", `bongdainfo ${r.status}`);
        return { text: await r.text(), finalUrl: r.url || url };
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        last = String(e); await this.sleep(1500 * (i + 1));
      }
    }
    throw new ProviderError("livescore", "http", `bongdainfo het lan thu: ${last}`);
  }
  /** Thu lan luot cac ten mien; ten mien nao doc ra it nhat 1 tran thi dung. Moi ten mien deu hong -> nem ProviderError ghi ro tung ten mien (baseline dua vao providerFailures, ESPN va LiveScore van chay). */
  private async load(): Promise<EspnEvent[]> {
    // 1) Kenh du lieu that (/gf/data/bf_*.js + runOddsData): co du tran va kèo. Hong thi roi ve HTML (chi co vai dong, thuong khong co kèo).
    const problems: string[] = [];
    if (this.useFeed) {
      try { const ev = await loadFeedEvents(this.fetchImpl, this.origin, this.offset, undefined, undefined, (t) => { this.trace = t; }); if (ev.length) return ev; problems.push("feed: doc duoc nhung khong tran nao co kèo"); } catch (e) { problems.push(`feed: ${e instanceof Error ? e.message : String(e)}`); }
    }
    this.feedError = problems.join(" | ");
    let lastErr: ProviderError | null = null;
    for (const url of this.urls) {
      try {
        const got = await this.getText(url);
        if (got === null) { problems.push(`${new URL(url).host}: bongdainfo 404`); lastErr = new ProviderError("livescore", "http", "bongdainfo 404"); continue; }
        const ev = parseBongdaInfoHtml(got.text, this.offset);
        if (!ev.length) { problems.push(`${new URL(url).host}: tai duoc ${got.text.length} byte nhung khong doc ra tran nao (doi bo cuc?)`); lastErr = new ProviderError("livescore", "shape", `bongdainfo khong doc ra tran nao tu ${new URL(url).host}`); continue; }
        try { this.origin = new URL(got.finalUrl).origin; } catch { /* giu goc cu */ }
        return ev;
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;
        problems.push(`${new URL(url).host}: ${e.message}`); lastErr = e;
      }
    }
    if (this.urls.length === 1 && lastErr && !this.useFeed) throw lastErr;
    throw new ProviderError("livescore", "http", `bongdainfo: moi ten mien deu loi - ${problems.join(" | ")}`);
  }
  async eventsOnUtcDate(_league: LeagueCode, dateUtc: string): Promise<EspnEvent[]> {
    this.cache ??= this.load().catch((e) => { this.cache = null; throw e; });
    return (await this.cache).filter((e) => e.kickoffUtc.slice(0, 10) === dateUtc);
  }
  /** Vi sao tran nay khong co kèo, theo dung du lieu vua tai. Chi de bao cao, khong doi cach lay kèo. */
  async diagnose(home: string, away: string, kickoffUtc: string): Promise<string> {
    let events: EspnEvent[];
    try { events = await this.eventsOnUtcDate("EPL", kickoffUtc.slice(0, 10)); }
    catch (e) { return `KHONG TAI DUOC trang: ${e instanceof Error ? e.message : String(e)}`; }
    const ko = Date.parse(kickoffUtc);
    const gap = (iso: string | null): number => (iso ? Math.abs(Date.parse(iso) - ko) / 3600000 : Infinity);
    if (!this.trace) {
      const found = events.some((e) => gap(e.kickoffUtc) <= 3 && sameClub(home, e.homeName) && sameClub(away, e.awayName));
      return `KENH DU LIEU LOI (${this.feedError || "dang tat"}); trang HTML du phong ${found ? "co tran nay" : "khong co tran nay"}`;
    }
    const all = this.trace.matches.map((m) => ({ m, iso: feedTimeToIso(m.time, this.offset) }));
    const hits = all.filter(({ m, iso }) => gap(iso) <= 3 && sameClub(home, m.home) && sameClub(away, m.away));
    if (hits.length > 1) return `TRUNG TEN: ${hits.length} tran cung khop (${hits.map(({ m }) => `${m.home} - ${m.away}, id ${m.id}`).join("; ")})`;
    if (!hits.length) {
      const near = all.filter(({ m, iso }) => gap(iso) <= 48 && (sameClub(home, m.home) || sameClub(away, m.away))).slice(0, 3);
      return near.length
        ? `LECH TEN/GIO: chi thay ${near.map(({ m, iso }) => `${m.home} - ${m.away} (${iso})`).join("; ")}; can ${home} - ${away} (${kickoffUtc})`
        : `NGUON CHUA CO TRAN trong danh sach (${all.length} tran)`;
    }
    const { m } = hits[0], row = this.trace.odds.get(m.id);
    if (!row) return `SBOBET CHUA CO KEO cho tran id ${m.id}`;
    if (!bookFromRunOdds(row)) return `SO KEO KHONG DOC DUOC, tran id ${m.id}: ${JSON.stringify(row)}`;
    return `NGUON CO KEO (tran id ${m.id}) nhung app khong lay: loi code, can xem lai`;
  }
  /** Kèo SBOBET (chap, tai/xiu, 1X2) cua mot tran DA GHEP duoc. Link lay tu chinh hang cua tran (match/1x2-ID -> odd-ID); chi khi hang khong co link moi ghep theo ten mien dang dung. Khong lay duoc thi tra [] (FreeSources dung 1X2 cua trang danh sach). */
  detail(ev: EspnEvent): Promise<BookOdds[]> {
    const id = /^bdi:(\d+)$/.exec(ev.id)?.[1];
    if (!id) return Promise.resolve([]);
    if (!this.details.has(id)) this.details.set(id, (async () => {
      const fromLink = ev.detailUrl ? oddsUrlFromLink(new URL(ev.detailUrl, this.origin).href) : null;
      const candidates = [...new Set([...(fromLink ? [fromLink] : []), ...ODDS_PAGE_PATHS.map((p) => `${this.origin}/match/${p}-${id}/`)])];
      for (const u of candidates) {
        const got = await this.getText(u).catch((e) => { if (e instanceof ProviderError) return null; throw e; });
        const b = got ? parseBongdaMatchPage(got.text) : null;
        if (b) return [b];
      }
      return [];
    })());
    return this.details.get(id)!;
  }
}
