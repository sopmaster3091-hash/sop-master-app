// KEO THE TU DONG tu oddschecker.com: thi truong "Total Cards" (Tai/Xiu tong the ca tran).
// Luong: trang giai (liet ke tran) -> tim link tran khop 2 doi -> mo `<tran>/winner` bang trinh duyet, go "Total Cards" vao Market Search,
// mo "Compare All Odds" -> doc bang gia theo tung nha cai. (Total Cards KHONG co URL rieng va gia khong nam trong HTML goc: duoc tai bang JS.)
//
// DA KIEM CHUNG: phan DOC bang (parseCardsHtml) va tim link tran (eventsFromHtml) chay tren HTML that do nguoi dung luu tu trinh duyet (test/fixtures).
// CHUA KIEM CHUNG: phan DIEU KHIEN trinh duyet (oddscheckerBrowser.ts) - can chay thu o noi truy cap duoc oddschecker (workflow "Kiem tra oddschecker").
//
// Quy tac (giong kqbdCorners): khong doan; mot cap Tai/Xiu chi hop le khi CUNG MOT NHA CAI co ca hai cua va bien loi nhuan 1/a+1/b nam trong 0.97..1.12.
// Khong tron "gia tot nhat" cua nha cai khac nhau (se tao cap gia khong ton tai, bien < 1 -> Edge ao).
import { mainLine } from "./tracking.ts";
import type { ExtraLine } from "./extraOdds.ts";

export const OC_BASE = "https://www.oddschecker.com";
/** Duong dan giai. CHI EPL da xac nhan (tu URL ban cung cap); cac giai con lai la suy doan, doi bang ODDSCHECKER_LEAGUE_PATHS="LALIGA:football/spain/la-liga,...". */
export const OC_LEAGUE_PATH: Record<string, string> = {
  EPL: "football/english/premier-league",
  LALIGA: "football/spain/la-liga",
  SERIE_A: "football/italy/serie-a",
  BUNDESLIGA: "football/german/bundesliga",
  LIGUE_1: "football/french/ligue-1",
  C1: "football/champions-league",
  C2: "football/europa-league",
  C3: "football/europa-conference-league",
};
export const MARGIN_MIN = 0.97, MARGIN_MAX = 1.12;

export function parseLeaguePaths(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = { ...OC_LEAGUE_PATH };
  for (const part of (raw ?? "").split(",")) {
    const [lg, p] = part.split(":").map((x) => x.trim());
    if (lg && p && /^football\/[a-z0-9\/-]+$/.test(p)) out[lg] = p;
  }
  return out;
}

// ---------------------------------------------------------------- doc bang gia
export interface ParsedCards {
  /** book -> line -> {over, under} (thap phan). */
  books: Map<string, Map<number, { over?: number; under?: number }>>;
  bookNames: Map<string, string>;
  marketId: string | null;
  problems: string[];
}

const attrsOf = (tag: string): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1].toLowerCase()] = m[2] ?? m[3] ?? "";
  return o;
};
const decode = (s: string): string => s.replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
const textOf = (s: string): string => decode(s.replace(/<[^>]*>/g, ""));

/** "13/8" -> 2.625 ; "1/ 1000" -> 1.001 ; "2.63" -> 2.63 ; "EVS"/"EVENS" -> 2. null neu khong doc duoc. */
export function oddsToDecimal(s: string): number | null {
  const t = s.replace(/\s+/g, "").toLowerCase();
  if (t === "evs" || t === "evens") return 2;
  const f = /^(\d+)\/(\d+)$/.exec(t);
  if (f) { const d = Number(f[2]); return d > 0 ? 1 + Number(f[1]) / d : null; }
  if (/^\d+(\.\d+)?$/.test(t)) { const x = Number(t); return x > 1 ? x : null; }
  return null;
}

/** Ten lua chon -> { side, line } voi "Over 3.5", "Under 4.5", "Over 3.5 Cards". Chap nhan dong .5 va nguyen; khong nhan "Exactly 4"... */
export function parseSelection(name: string): { side: "over" | "under"; line: number } | null {
  const m = /^(over|under)\s+(\d+(?:\.\d+)?)(?:\s+cards?)?$/i.exec(decode(name));
  if (!m) return null;
  const line = Number(m[2]);
  return line > 0 ? { side: m[1].toLowerCase() as "over" | "under", line } : null;
}

/**
 * Doc bang "Total Cards" tu HTML da render cua trang tran oddschecker (cau truc XAC NHAN tu trang that, 12/2026):
 *   <section id="market_<id>"> ... <div class="_MarketHeaderText_..">Total Cards</div> ...
 *     <div data-testid="odds-grid-bet-row"> <span data-testid="grid-bet">Over 3.5</span>
 *        <button data-bk="B3" data-testid="odds-cell">8/11</button> ... </div>
 *   ten nha cai: <a data-testid="bookmaker-clickout" data-bk="B3" title="Bet365">
 * Gia o dang phan so. Bang chi co trong HTML sau khi trinh duyet go "Total Cards" vao Market Search va mo "Compare All Odds" (xem oddscheckerBrowser.ts).
 */
export function parseCardsHtml(html: string): ParsedCards {
  const out: ParsedCards = { books: new Map(), bookNames: new Map(), marketId: null, problems: [] };
  for (const m of html.matchAll(/<a\b[^>]*>/g)) {
    const a = attrsOf(m[0]);
    if (a["data-testid"] === "bookmaker-clickout" && a["data-bk"] && a["title"] && !out.bookNames.has(a["data-bk"])) out.bookNames.set(a["data-bk"], decode(a["title"]));
  }
  // Phan "Total Cards" CHINH XAC (khong lay "Total Cards 3-Way", "Total Home Team Cards"...): section market_<id> co tieu de dung ten do.
  // Bang nha cai nam o section ANH EM ngay sau (data-testid="odds-grid-background") trong cung <article data-testid="odds-grid">.
  const all = html.split(/<section\b/i).slice(1);
  const at = all.findIndex((x) => /^[^>]*\bid="market_\d+"/.test(x) && /_MarketHeaderText_[^"]*">\s*Total Cards\s*</.test(x));
  if (at < 0) { out.problems.push("khong thay thi truong 'Total Cards' trong trang (chua go tim kiem / tran khong co keo the)"); return out; }
  out.marketId = /id="market_(\d+)"/.exec(all[at])?.[1] ?? null;
  let sec = "";
  for (let k = at + 1; k < all.length && !/^[^>]*\bid="market_\d+"/.test(all[k]); k++) if (/data-testid="odds-grid-background"/.test(all[k].slice(0, 300))) { sec = all[k]; break; }
  const g = sec.indexOf('data-testid="odds-grid-desktop"');
  if (g < 0) { out.problems.push("co thi truong 'Total Cards' nhung chua mo bang nha cai (Compare All Odds)"); return out; }
  for (const raw of sec.slice(g).split('data-testid="odds-grid-bet-row"').slice(1)) {
    const nm = /data-testid="grid-bet"[^>]*>([\s\S]*?)<\/span>/.exec(raw);
    const sel = nm ? parseSelection(textOf(nm[1])) : null;
    if (!sel) continue;
    for (const m of raw.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
      const a = attrsOf(m[0].slice(0, m[0].indexOf(">") + 1));
      if (a["data-testid"] !== "odds-cell" || !a["data-bk"]) continue;
      const dec = oddsToDecimal(textOf(m[1]));
      if (dec === null) continue;
      const lines = out.books.get(a["data-bk"]) ?? new Map<number, { over?: number; under?: number }>();
      const cell = lines.get(sel.line) ?? {};
      cell[sel.side] = Math.round(dec * 1000) / 1000;
      lines.set(sel.line, cell);
      out.books.set(a["data-bk"], lines);
    }
  }
  if (out.books.size === 0) out.problems.push("bang 'Total Cards' khong co o gia nao");
  return out;
}

const marginOk = (a: number, b: number): boolean => { const m = 1 / a + 1 / b; return m >= MARGIN_MIN && m <= MARGIN_MAX; };

export interface CardLinesPick { bookmaker: string; bookmakerCode: string; lines: ExtraLine[]; main: ExtraLine | null; why: string[] }

/**
 * Chon MOT nha cai co cap Tai/Xiu day du va hop le. `prefer` = ma nha cai (data-bk) uu tien theo thu tu; khong co thi lay nha cai nhieu dong hop le nhat
 * (hoa: bien loi nhuan o dong chinh thap hon). Moi dong thanh mot ExtraLine {kind:"CARD", market:"OU", a:Tai, b:Xiu}.
 */
export function pickCardLines(p: ParsedCards, prefer: string[] = []): CardLinesPick | null {
  const cand: { code: string; lines: ExtraLine[]; margin: number; dropped: string[] }[] = [];
  for (const [code, byLine] of p.books) {
    const name = p.bookNames.get(code) ?? code;
    const lines: ExtraLine[] = [], dropped: string[] = [];
    for (const [line, c] of [...byLine].sort((x, y) => x[0] - y[0])) {
      if (c.over === undefined || c.under === undefined) { dropped.push(`${line}: thieu mot cua`); continue; }
      if (!marginOk(c.over, c.under)) { dropped.push(`${line}: bien ${(1 / c.over + 1 / c.under).toFixed(3)} ngoai ${MARGIN_MIN}..${MARGIN_MAX}`); continue; }
      lines.push({ kind: "CARD", market: "OU", line, a: c.over, b: c.under, bookmaker: `oddschecker:${name}` });
    }
    if (!lines.length) continue;
    const m = mainLine(lines)!;
    cand.push({ code, lines, margin: 1 / m.a + 1 / m.b, dropped });
  }
  if (!cand.length) return null;
  const pref = prefer.map((x) => x.toLowerCase());
  const byPref = (c: { code: string }): number => { const i = pref.indexOf(c.code.toLowerCase()); return i < 0 ? Infinity : i; };
  cand.sort((x, y) => byPref(x) - byPref(y) || y.lines.length - x.lines.length || x.margin - y.margin);
  const best = cand[0];
  return { bookmaker: best.lines[0].bookmaker, bookmakerCode: best.code, lines: best.lines, main: mainLine(best.lines), why: best.dropped };
}

// ---------------------------------------------------------------- tim link tran trong trang giai
const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const STOP = new Set(["fc", "afc", "cf", "sc", "ac", "as", "ud", "cd", "sv", "fk", "nk", "kf", "us", "rc", "rcd", "the", "and", "hove"]);
const toks = (s: string): string[] => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
const distinct = (s: string): string[] => { const t = toks(s).filter((x) => !STOP.has(x)); return t.length ? t : toks(s); };

/** Slug doi ("man-utd", "brighton") khop mot trong cac ten? Hai tap token phai bao ham nhau (mot chieu) va khong rong. */
export function slugMatches(slug: string, names: string[]): boolean {
  const s = distinct(slug.replace(/-/g, " "));
  if (!s.length) return false;
  return names.some((n) => { const t = distinct(n); return t.length > 0 && (s.every((x) => t.includes(x)) || t.every((x) => s.includes(x))); });
}

export interface OcEvent { base: string; homeSlug: string; awaySlug: string }
/** Moi link dang /football/<nuoc>/<giai>/<nha>-v-<khach>[/thi-truong] trong trang. Trung -> giu mot. */
export function eventsFromHtml(html: string, leaguePath: string): OcEvent[] {
  const seen = new Map<string, OcEvent>();
  const re = new RegExp(String.raw`href=["'](?:https?://www\.oddschecker\.com)?/(${leaguePath.replace(/\//g, "\\/")}/([a-z0-9-]+)-v-([a-z0-9-]+))(?:/[a-z0-9-]*)?(?:[?#][^"']*)?["']`, "g");
  for (const m of html.matchAll(re)) if (!seen.has(m[1])) seen.set(m[1], { base: m[1], homeSlug: m[2], awaySlug: m[3] });
  return [...seen.values()];
}

/** Tran khop CA HAI doi (nha dung truoc khach). 0 hoac >1 tran -> null (khong chac thi bo). */
export function findEvent(events: OcEvent[], i: { home: string[]; away: string[] }): OcEvent | null {
  const hits = events.filter((e) => slugMatches(e.homeSlug, i.home) && slugMatches(e.awaySlug, i.away));
  return hits.length === 1 ? hits[0] : null;
}

// ---------------------------------------------------------------- lay trang qua trinh duyet
export class OcBlocked extends Error {}
/** Nguon HTML. Ban that = trinh duyet (oddscheckerBrowser.ts), vi bang the chi duoc tai sau khi go tim kiem; test dung ban gia. */
export interface OcPages {
  /** HTML trang giai (co link cac tran). */
  hubHtml(leaguePath: string): Promise<string>;
  /** HTML trang tran sau khi da mo bang Total Cards. Nem OcBlocked neu bi chan. */
  cardsHtml(eventBase: string): Promise<string>;
}
export interface OcOptions { prefer?: string[]; leaguePaths?: Record<string, string>; budgetMs?: number; now?: () => number }
export interface CardsForMatch { lines: ExtraLine[]; main: ExtraLine | null; bookmaker: string | null; url: string | null; why: string[] }

export class OddscheckerCards {
  /** Bi chan mot lan thi ngung cho cac tran con lai; het ngan sach thoi gian cung vay. */
  blocked: string | null = null;
  private hubs = new Map<string, Promise<OcEvent[]>>();
  private pages: OcPages; private o: OcOptions; private t0: number;
  constructor(pages: OcPages, o: OcOptions = {}) { this.pages = pages; this.o = o; this.t0 = (o.now ?? Date.now)(); }

  private hub(league: string): Promise<OcEvent[]> {
    const path = (this.o.leaguePaths ?? OC_LEAGUE_PATH)[league];
    if (!path) return Promise.reject(new Error(`chua biet duong dan oddschecker cua giai ${league}`));
    if (!this.hubs.has(league)) this.hubs.set(league, this.pages.hubHtml(path).then((h) => { const ev = eventsFromHtml(h, path); if (!ev.length) throw new Error(`trang giai ${league} khong co link tran nao (doi cau truc?)`); return ev; }));
    return this.hubs.get(league)!;
  }

  async forMatch(i: { league: string; home: string[]; away: string[] }): Promise<CardsForMatch> {
    const none = (why: string, url: string | null = null): CardsForMatch => ({ lines: [], main: null, bookmaker: null, url, why: [why] });
    if (this.blocked) return none(this.blocked);
    if (this.o.budgetMs !== undefined && (this.o.now ?? Date.now)() - this.t0 > this.o.budgetMs) { this.blocked = "het ngan sach thoi gian cho oddschecker"; return none(this.blocked); }
    try {
      const ev = findEvent(await this.hub(i.league), i);
      if (!ev) return none("khong tim thay tran tren oddschecker (hoac trung/mo ho)");
      const url = `${OC_BASE}/${ev.base}/winner`;
      const parsed = parseCardsHtml(await this.pages.cardsHtml(ev.base));
      if (parsed.problems.length) return none(parsed.problems.join("; "), url);
      const pick = pickCardLines(parsed, this.o.prefer);
      if (!pick) return none("khong nha cai nao co cap Tai/Xiu hop le (thieu cua hoac bien loi nhuan la)", url);
      return { lines: pick.lines, main: pick.main, bookmaker: pick.bookmaker, url, why: pick.why };
    } catch (e) {
      if (e instanceof OcBlocked) this.blocked = e.message;
      return none(e instanceof Error ? e.message : String(e));
    }
  }
}
