// Doc kenh du lieu that cua BongdaInfo (thay vi HTML chi co 3 dong): /gf/data/bf_vn_nt.js (tran + giai) va runOddsData_<nha cai>.txt (keo).
// Cau truc suy ra tu soccer.js cua trang: A[i]=tran ([0]=id,[1]=chi so giai trong B,[4]=nha,[5]=khach,[6]=gio "nam,thang(0-11),ngay,gio,phut,giay",[8]=trang thai), B[i]=giai ([0]=id giai,[1]=nhan,[2]=ten,[7]=phu),
// C[i]=quoc gia. runOddsData: "id!hang1!hang2...$id!..." — hang 1=chap, 2=1X2, 3=tai/xiu (sau do la hiep 1); moi hang [dau0,muc0,cuoi0 | dau1,muc1,cuoi1 | ...] (3 so dau = keo dau, 3 so tiep = keo hien tai).
import vm from "node:vm";
import type { BookOdds } from "./types.ts";
import type { EspnEvent } from "./espnOdds.ts";

export interface BfLeague { index: number; id: string; label: string; name: string; raw: string[] }
export interface BfMatch { id: string; leagueIndex: number; home: string; away: string; time: string; state: string }
export interface BfFeed { matchcount: number; leagues: BfLeague[]; matches: BfMatch[]; err?: string }

const s = (x: unknown): string => (x == null ? "" : String(x));

/** Chay file bf_*.js trong vm roi doc A/B. Tra null neu khong co A va B. */
export function evalBfFeed(js: string): BfFeed | null {
  const ctx: Record<string, unknown> = { Array, Object, String, Number, Date, Math, parseInt, parseFloat, console: { log() {} } };
  vm.createContext(ctx);
  let err = "";
  try { vm.runInContext(js, ctx, { timeout: 3000 }); } catch (x) { err = x instanceof Error ? x.message : String(x); }   // file co the goi ham cua trang sau khi gan A/B: van doc phan da gan
  let r: { A: unknown[][] | null; B: unknown[][] | null; mc: number | null } | undefined;
  try { vm.runInContext("this.__r={A:typeof A!=='undefined'?A:null,B:typeof B!=='undefined'?B:null,mc:typeof matchcount!=='undefined'?matchcount:null};", ctx); r = ctx.__r as typeof r; } catch { return null; }
  if (!r || (!r.A && !r.B)) return null;
  const leagues: BfLeague[] = [];
  (r.B ?? []).forEach((b, i) => { if (Array.isArray(b)) leagues.push({ index: i, id: s(b[0]), label: s(b[1]), name: s(b[2]), raw: b.map(s) }); });
  const matches: BfMatch[] = [];
  (r.A ?? []).forEach((a) => { if (Array.isArray(a)) matches.push({ id: s(a[0]), leagueIndex: Number(a[1]), home: s(a[4]).replace(/<[^>]*>/g, ""), away: s(a[5]).replace(/<[^>]*>/g, ""), time: s(a[6]), state: s(a[8]) }); });
  return { matchcount: Number(r.mc ?? matches.length), leagues, matches, ...(err ? { err } : {}) };
}

export type OddsRow = { first: [number, number, number]; live: [number, number, number] } | null;
export interface RunOdds { ah: OddsRow; x12: OddsRow; ou: OddsRow }

const num = (x: string | undefined): number => (x === undefined || x === "" ? NaN : Number(x));
function oddsRow(row: string | undefined): OddsRow {
  if (!row) return null;
  const p = row.split(",");
  const first: [number, number, number] = [num(p[0]), num(p[1]), num(p[2])], live: [number, number, number] = [num(p[3]), num(p[4]), num(p[5])];
  return first.every(Number.isNaN) && live.every(Number.isNaN) ? null : { first, live };
}
/** runOddsData_<id>.txt -> Map<idTran, {ah,x12,ou}> (chi ca tran, khong gom hiep 1). */
export function parseRunOddsData(txt: string): Map<string, RunOdds> {
  const out = new Map<string, RunOdds>();
  for (const rec of txt.split("$")) {
    const t = rec.split("!");
    if (!t[0]?.trim()) continue;
    out.set(t[0].trim(), { ah: oddsRow(t[1]), x12: oddsRow(t[2]), ou: oddsRow(t[3]) });
  }
  return out;
}

const CUP = /champion|europa|conference|uefa|\bC[123]\b|\bUCL\b|\bUEL\b|\bUECL\b|ch[aâ]u [aâ]u|c[uú]p/i;

/** Thu tat ca kenh va in ra de doi chieu; saveDebug luu file tho. */
export async function probeBfFeeds(fetchImpl: typeof fetch, save: (name: string, body: string) => void, company = "31"): Promise<string> {
  const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", "Accept": "*/*", "Referer": "https://bongdainfox.tv/", "Origin": "https://bongdainfox.tv" };
  const out: string[] = [];
  const get = async (url: string): Promise<{ status: number; text: string } | string> => {
    try { const r = await fetchImpl(url, { headers: H }); return { status: r.status, text: await r.text() }; } catch (x) { return `LOI ${x instanceof Error ? x.message : String(x)}`; }
  };
  const v = Math.floor(Date.now() / 10000);
  let firstId = "";
  let liveIds: string[] = [];
  for (const [tag, path] of [["live-time", "bf_vn_nt.js"], ["live-league", "bf_vn1_nt.js"]] as const) {
    const url = `https://bongdainfox.tv/gf/data/${path}?v=${v}`;
    const r = await get(url);
    if (typeof r === "string") { out.push(`[feed ${tag}] ${url} -> ${r}`); continue; }
    save(`feed-${tag}.js`, r.text.slice(0, 900000));
    const f = r.status === 200 ? evalBfFeed(r.text) : null;
    out.push(`[feed ${tag}] ${url} -> HTTP ${r.status}, ${r.text.length} bytes${f ? `, ${f.matches.length} tran/${f.matchcount}, ${f.leagues.length} giai${f.err ? ` (file bao loi khi chay: ${f.err})` : ""}` : r.status === 200 ? ", KHONG doc duoc A/B" : ""}`);
    if (!f) { if (r.status === 200) out.push(`   dau file: ${r.text.slice(0, 300).replace(/\s+/g, " ")}`); continue; }
    if (f.matches[0]) { out.push(`   tran dau: ${JSON.stringify(f.matches[0])}; gio cuoi: ${f.matches[f.matches.length - 1]?.time}`); if (!liveIds.length) { firstId = f.matches[0].id; liveIds = f.matches.map((m) => m.id); } }
    if (f.leagues[0]) out.push(`   giai dau (tat ca cot): ${f.leagues[0].raw.join(" | ")}`);
    const per = new Map<number, number>(); for (const m of f.matches) per.set(m.leagueIndex, (per.get(m.leagueIndex) ?? 0) + 1);
    const cups = f.leagues.filter((l) => CUP.test(l.raw.join(" ")));
    out.push(`   giai kieu cup/Champions/Europa/Conference (id | nhan | ten | so tran): ${cups.map((l) => `${l.id} | ${l.label} | ${l.name} | ${per.get(l.index) ?? 0}`).join(" ;; ") || "(khong thay)"}`);
    for (const l of cups.filter((l) => (per.get(l.index) ?? 0) > 0).slice(0, 6)) out.push(`      ${l.name}: ${f.matches.filter((m) => m.leagueIndex === l.index).slice(0, 4).map((m) => `${m.home}-${m.away} (${m.time}, id ${m.id})`).join("; ")}`);
  }
  for (const [tag, url] of [["goal@bongdainfox", `https://bongdainfox.tv/gf/data/odds/en/goal${company}.xml?${v}`], ["goal@data1", `https://data1.sportflowlivez.com/gf/data/odds/en/goal${company}.xml?${v}`], ["ch_goal", `https://data1.sportflowlivez.com/gf/data/odds/en/ch_goal${company}.xml?${v}`], ["runOddsData", `https://data1.sportflowlivez.com/gf/data/odds/en/runOddsData_${company}.txt`]] as const) {
    const r = await get(url);
    if (typeof r === "string") { out.push(`[keo ${tag}] ${url} -> ${r}`); continue; }
    save(`feed-odds-${tag}.txt`, r.text.slice(0, 600000));
    out.push(`[keo ${tag}] HTTP ${r.status}, ${r.text.length} bytes; dau: ${r.text.slice(0, 260).replace(/\s+/g, " ")}`);
    if (tag === "runOddsData" && r.status === 200) {
      const m = parseRunOddsData(r.text);
      const pick = (firstId && m.get(firstId) ? firstId : [...m.keys()][0]) ?? "";
      out.push(`   ${m.size} tran co keo; ${liveIds.filter((id) => m.has(id)).length}/${liveIds.length} tran trong feed co keo; vi du ${pick}: ${JSON.stringify(m.get(pick) ?? null)}`);
      const withOdds = liveIds.find((id) => m.get(id)?.ah); if (withOdds) out.push(`   tran trong feed co keo chap dau tien: ${withOdds} ${JSON.stringify(m.get(withOdds))}`);
    }
  }
  return out.join("\n");
}

// ---- Chuyen feed thanh EspnEvent (co san kèo) de cong vao OddsFeed ----
export const FEED_ODDS_ORIGIN = "https://data1.sportflowlivez.com";
export const FEED_COMPANY = "31";   // 31 = Sbobet (CompanySel cua trang)

const inMargin = (a: number, b: number): boolean => { const m = 1 / a + 1 / b; return m >= 0.97 && m <= 1.12; };
/** Gia chap/tai-xiu cua feed viet kieu HK/Malay: duong x -> 1+x, am x -> 1+1/|x|. Kiem bang bien loi nhuan; neu khong khop thu coi la thap phan san. */
function pairDecimal(a: number, b: number): [number, number] | null {
  const hk = (x: number): number => (x >= 0 ? 1 + x : 1 + 1 / Math.abs(x));
  const tries: [number, number][] = [[hk(a), hk(b)], [a, b]];
  for (const [x, y] of tries) if (x > 1 && y > 1 && inMargin(x, y)) return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
  return null;
}
const pick3 = (r: OddsRow): [number, number, number] | null => { const c = r?.live.every(Number.isFinite) ? r.live : r?.first.every(Number.isFinite) ? r.first : null; return c ?? null; };

/** Mot tran trong feed + kèo -> BookOdds (kèo truoc tran; uu tien cot "kèo hien tai", khong co thi "kèo dau"). null neu khong co thi truong nao. */
export function bookFromRunOdds(o: RunOdds | undefined): BookOdds | null {
  if (!o) return null;
  const firstOnly = (r: OddsRow): OddsRow => (r && r.first.every(Number.isFinite) ? { first: r.first, live: [NaN, NaN, NaN] } : null);
  const cur = bookOf(o);
  if (cur) { const op = bookOf({ ah: firstOnly(o.ah), x12: firstOnly(o.x12), ou: firstOnly(o.ou) }); if (op) cur.open = { x12: op.x12, ah: op.ah, ou: op.ou }; }
  return cur;
}
function bookOf(o: RunOdds): BookOdds | null {
  const book: BookOdds = { name: "BongdaInfo", ah: [], ou: [] };
  const ah = pick3(o.ah); if (ah) { const d = pairDecimal(ah[0], ah[2]); if (d) book.ah.push({ line: ah[1] === 0 ? 0 : -ah[1], home: d[0], away: d[1] }); }
  const ou = pick3(o.ou); if (ou && ou[1] > 0) { const d = pairDecimal(ou[0], ou[2]); if (d) book.ou.push({ line: ou[1], over: d[0], under: d[1] }); }
  const x = pick3(o.x12); if (x && x.every((v) => v >= 1.01 && v <= 60)) book.x12 = { home: x[0], draw: x[1], away: x[2] };
  return book.ah.length || book.ou.length || book.x12 ? book : null;
}

/** "2026-12-13 13:00:00" (UTC) hoac "2026,11,13,13,0,0" (thang tinh tu 0) -> ISO. */
export function feedTimeToIso(t: string, utcOffsetHours = 0): string | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t.trim());
  let ms: number;
  if (m) ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - utcOffsetHours, +m[5], +(m[6] ?? 0));
  else { m = /^(\d{4}),(\d{1,2}),(\d{1,2}),(\d{1,2}),(\d{1,2})(?:,(\d{1,2}))?/.exec(t.trim()); if (!m) return null; ms = Date.UTC(+m[1], +m[2], +m[3], +m[4] - utcOffsetHours, +m[5], +(m[6] ?? 0)); }
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** Ghep feed tran (A/B) voi runOddsData. Chi giu tran co it nhat mot thi truong; id = "bdf:<id>". */
export function feedToEvents(feed: BfFeed, odds: Map<string, RunOdds>, utcOffsetHours = 0): EspnEvent[] {
  const out: EspnEvent[] = [];
  for (const m of feed.matches) {
    const book = bookFromRunOdds(odds.get(m.id));
    const iso = feedTimeToIso(m.time, utcOffsetHours);
    if (!book || !iso || !m.home || !m.away) continue;
    const lg = feed.leagues.find((l) => l.index === m.leagueIndex);
    out.push({ id: `bdf:${m.id}`, homeName: m.home, awayName: m.away, kickoffUtc: iso, books: [book], ...(lg ? { leagueId: lg.id, leagueLabel: lg.name || lg.label } : {}) });
  }
  return out;
}

/** Du lieu tho cua lan tai gan nhat, de giai thich vi sao mot tran thieu kèo. */
export interface FeedTrace { matches: BfMatch[]; odds: Map<string, RunOdds> }

/** Tai feed that. Thu bf_vn1_nt.js roi bf_vn_nt.js (file nao cung duoc); kèo tu runOddsData. Ném Error khi khong doc duoc gi. */
export async function loadFeedEvents(fetchImpl: typeof fetch, origin: string, utcOffsetHours = 0, oddsOrigin = FEED_ODDS_ORIGIN, company = FEED_COMPANY, trace?: (t: FeedTrace) => void): Promise<EspnEvent[]> {
  const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", "Accept": "*/*", "Referer": `${origin}/`, "Origin": origin };
  const text = async (url: string): Promise<string> => {
    let last = "";
    for (let i = 0; i < 3; i++) {
      try { const r = await fetchImpl(url, { headers: H }); if (r.ok) return await r.text(); last = `HTTP ${r.status}`; } catch (x) { last = x instanceof Error ? x.message : String(x); }
      await new Promise((res) => setTimeout(res, 800 * (i + 1)));
    }
    throw new Error(`${url} -> ${last}`);
  };
  const v = Math.floor(Date.now() / 10000);
  let feed: BfFeed | null = null; const errs: string[] = [];
  for (const f of ["bf_vn1_nt.js", "bf_vn_nt.js"]) {
    try { feed = evalBfFeed(await text(`${origin}/gf/data/${f}?v=${v}`)); if (feed?.matches.length) break; errs.push(`${f}: khong doc ra tran`); } catch (x) { errs.push(x instanceof Error ? x.message : String(x)); }
  }
  if (!feed?.matches.length) throw new Error(`feed tran: ${errs.join(" | ")}`);
  const odds = parseRunOddsData(await text(`${oddsOrigin}/gf/data/odds/en/runOddsData_${company}.txt`));
  trace?.({ matches: feed.matches, odds });
  return feedToEvents(feed, odds, utcOffsetHours);
}
