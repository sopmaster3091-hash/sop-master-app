// BongdaInfo (bongdainfox.tv/ty-le-chau-au/): bang ty le CHAU AU = 1X2 thap phan nhieu nha cai. Cong keo thu hai canh ESPN (OddsFeed).
// LUU Y: phan tach HTML (parseBongdaInfoHtml) viet theo bo cuc DU DOAN (o name='oddsData', 3 so 1X2 moi nha cai, gio dang "dd/MM HH:mm" GMT+7);
// chua doi chieu voi HTML that vi moi truong dung khong co mang. Sai bo cuc => tra [] (khong bia kèo). Chay Actions "kiem-tra-nguon" de xem dong that.
import type { BookOdds, LeagueCode } from "./types.ts";
import { ProviderError } from "./types.ts";
import type { EspnEvent } from "./espnOdds.ts";

export const BONGDAINFO_URL = "https://bongdainfox.tv/ty-le-chau-au/";
const SITE_UTC_OFFSET_H = 7;   // trang Viet Nam hien gio GMT+7

const strip = (h: string): string => h.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const num = (t: string): number | null => { const n = Number(t.replace(",", ".")); return Number.isFinite(n) ? n : null; };

/** "0" -> 0, "0.5" -> 0.5, "0/0.5" -> 0.25, "-0.5/1" -> -0.75, "1.5/2" -> 1.75 (so chap chau A, tinh theo doi nha). */
export function parseAsianLine(s: string): number | null {
  const t = s.trim().replace(/\s+/g, "");
  const m = /^([+-]?)(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(t);
  if (!m) return null;
  const a = Number(m[2]), b = m[3] === undefined ? a : Number(m[3]);
  const v = (a + b) / 2;
  return m[1] === "-" ? -v : v;
}

/** 3 so thap phan hop le cua 1X2 (1.01 den 30) -> x12; khong hop le -> null. */
function x12From(tokens: number[]): { home: number; draw: number; away: number } | null {
  for (let i = 0; i + 2 < tokens.length; i++) {
    const [h, d, a] = [tokens[i], tokens[i + 1], tokens[i + 2]];
    if ([h, d, a].every((x) => x >= 1.01 && x <= 30) && d >= 1.5) return { home: h, draw: d, away: a };   // hoa o bong da hiem khi < 1.5
  }
  return null;
}

/** Doc cac dong tran co o oddsData. Moi dong: gio "dd/MM HH:mm", hai ten doi (hai o chu dau tien), 3 so 1X2 dau tien trong cac o oddsData. */
export function parseBongdaInfoHtml(html: string, year: number): EspnEvent[] {
  const out: EspnEvent[] = [];
  for (const row of html.split(/<tr\b/i).slice(1)) {
    if (!/name\s*=\s*['"]oddsData['"]/i.test(row)) continue;
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => strip(m[1]));
    const tm = cells.map((c) => /(\d{1,2})\/(\d{1,2})(?:\/\d{4})?\s+(\d{1,2}):(\d{2})/.exec(c)).find(Boolean);
    if (!tm) continue;
    const ko = Date.UTC(year, Number(tm[2]) - 1, Number(tm[1]), Number(tm[3]) - SITE_UTC_OFFSET_H, Number(tm[4]));
    const names = cells.filter((c) => /[A-Za-zÀ-ỹ]{3}/.test(c) && !/\d{1,2}:\d{2}/.test(c)).slice(0, 2);
    if (names.length < 2) continue;
    const odds = [...row.matchAll(/<td\b[^>]*name\s*=\s*['"]oddsData['"][^>]*>([\s\S]*?)<\/td>/gi)].flatMap((m) => strip(m[1]).split(" ").map(num).filter((x): x is number => x !== null));
    const x12 = x12From(odds);
    if (!x12 || !Number.isFinite(ko)) continue;
    const book: BookOdds = { name: "BongdaInfo", x12, ah: [], ou: [] };
    out.push({ id: `bdi:${ko}:${names[0]}|${names[1]}`, homeName: names[0], awayName: names[1], kickoffUtc: new Date(ko).toISOString(), books: [book] });
  }
  return out;
}

const HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml", "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.5",
};

/** OddsFeed: 1 lan tai trang / lan chay (cache), tra cac tran cua ngay UTC. Trang khong chia theo giai nen moi giai nhan cung danh sach; khop theo ten doi + gio da. */
export class BongdaInfo {
  readonly name = "bongdainfo";
  private cache: Promise<EspnEvent[]> | null = null;
  private fetchImpl: typeof fetch; private url: string; private sleep: (ms: number) => Promise<void>;
  constructor(fetchImpl: typeof fetch = fetch, url = BONGDAINFO_URL, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
    this.fetchImpl = fetchImpl; this.url = url; this.sleep = sleep;
  }
  private async load(): Promise<EspnEvent[]> {
    let last = "";
    for (let i = 0; i < 3; i++) {
      try {
        const r = await this.fetchImpl(this.url, { headers: HEADERS });
        if (r.status === 429 || r.status >= 500) { last = String(r.status); await this.sleep(1500 * (i + 1)); continue; }
        if (!r.ok) throw new ProviderError("livescore", "http", `bongdainfo ${r.status}`);
        return parseBongdaInfoHtml(await r.text(), new Date().getUTCFullYear());
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        last = String(e); await this.sleep(1500 * (i + 1));
      }
    }
    throw new ProviderError("livescore", "http", `bongdainfo het lan thu: ${last}`);
  }
  async eventsOnUtcDate(_league: LeagueCode, dateUtc: string): Promise<EspnEvent[]> {
    this.cache ??= this.load().catch((e) => { this.cache = null; throw e; });
    return (await this.cache).filter((e) => e.kickoffUtc.slice(0, 10) === dateUtc);
  }
}
