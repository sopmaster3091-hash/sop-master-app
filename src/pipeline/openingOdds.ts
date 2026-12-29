// GD1: chon ke "mo cua" de hien tren the tran (1X2 chau Au, chap, tai/xiu).
// Uu tien Saba; neu thieu thi lay nha cai khac. Thieu thi de trong, khong dien thay (D1).
import type { BookOdds } from "../providers/types.ts";
import { mainAh, mainOu } from "./oddsAnalysis.ts";

export interface OpeningOdds {
  bookmaker: string;
  handicap: number | null; oddsHome: number | null; oddsAway: number | null;
  overunder: number | null; oddsOver: number | null; oddsUnder: number | null;
  x12: { home: number; draw: number; away: number } | null;
  now?: Omit<OpeningOdds, "now">;
}

// Thu tu uu tien (so thuong, khong dau). Nha cai khong co trong danh sach xep sau cung.
export const PREFERRED_BOOKS = ["saba", "sbo", "pinnacle", "bet365", "1xbet", "marathonbet", "betfair", "unibet", "william hill", "bwin"];
const rank = (name: string): number => {
  const n = name.toLowerCase();
  const i = PREFERRED_BOOKS.findIndex((p) => n.includes(p));
  return i < 0 ? PREFERRED_BOOKS.length : i;
};
const markets = (b: BookOdds): number => (b.x12 ? 1 : 0) + (b.ah.length ? 1 : 0) + (b.ou.length ? 1 : 0);

/** Chon nha cai chinh (Saba neu co ke, khong thi nha cai day du nhat), roi bu thi truong con thieu tu nha cai ke tiep. */
export function pickOpeningOdds(books: BookOdds[]): OpeningOdds | null {
  const usable = books.filter((b) => markets(b) > 0);
  if (usable.length === 0) return null;
  const saba = usable.filter((b) => b.name.toLowerCase().includes("saba"));
  const order = [...usable].sort((a, b) => markets(b) - markets(a) || rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  const primary = saba.length ? saba[0] : order[0];
  const rest = [...usable].filter((b) => b !== primary).sort((a, b) => rank(a.name) - rank(b.name) || markets(b) - markets(a) || a.name.localeCompare(b.name));
  const chain = [primary, ...rest];
  const used = new Set<string>([primary.name]);
  const o: OpeningOdds = { bookmaker: primary.name, handicap: null, oddsHome: null, oddsAway: null, overunder: null, oddsOver: null, oddsUnder: null, x12: null };
  for (const b of chain) {
    let took = false;
    if (!o.x12 && b.x12) { o.x12 = { ...b.x12 }; took = true; }
    if (o.handicap === null) { const a = mainAh(b); if (a) { o.handicap = a.line; o.oddsHome = a.home; o.oddsAway = a.away; took = true; } }
    if (o.overunder === null) { const u = mainOu(b); if (u) { o.overunder = u.line; o.oddsOver = u.over; o.oddsUnder = u.under; took = true; } }
    if (took) used.add(b.name);
  }
  o.bookmaker = [...used].join(" + ");
  // Gia mo that cua nha cai (neu co) thay cho gia luc quet; gia luc quet giu o `now` de ghi cot *_current.
  const opened = chain.find((b) => b.open)?.open;
  if (opened) {
    o.now = { ...o };
    const ah = mainAh({ name: "", ...opened } as BookOdds), ou = mainOu({ name: "", ...opened } as BookOdds);
    if (opened.x12) o.x12 = { ...opened.x12 };
    if (ah) Object.assign(o, { handicap: ah.line, oddsHome: ah.home, oddsAway: ah.away });
    if (ou) Object.assign(o, { overunder: ou.line, oddsOver: ou.over, oddsUnder: ou.under });
  }
  return o;
}

/** Doi gia thap phan (1.98) sang kieu Hong Kong (0.98): cach nha cai chau A hien gia chap va tai/xiu. 1X2 giu nguyen thap phan chau Au. */
export const hongKong = (decimal: number | null): number | null => (decimal === null ? null : Math.round((decimal - 1) * 1000) / 1000);

/** Cac cot cua baseline_scans (gia chap, tai/xiu luu kieu Hong Kong; 1X2 luu thap phan chau Au); chi them khoa co du lieu de lan chay sau khong ghi de bang null. */
export function openingColumns(o: OpeningOdds, nowIso: string): Record<string, unknown> {
  const c: Record<string, unknown> = { odds_bookmaker_opening: o.bookmaker, odds_opening_at: nowIso };
  if (o.handicap !== null) Object.assign(c, { handicap_opening: o.handicap, odds_home_opening: hongKong(o.oddsHome), odds_away_opening: hongKong(o.oddsAway) });
  if (o.overunder !== null) Object.assign(c, { overunder_opening: o.overunder, odds_over_opening: hongKong(o.oddsOver), odds_under_opening: hongKong(o.oddsUnder) });
  if (o.x12) Object.assign(c, { odds_1x2_home_opening: o.x12.home, odds_1x2_draw_opening: o.x12.draw, odds_1x2_away_opening: o.x12.away });
  return c;
}

/** Gia luc GD1 quet (khi nguon co gia mo rieng): ghi vao tracking_snapshots de man hinh Bien dong co ngay tu sang. */
export function currentColumns(o: Omit<OpeningOdds, "now">): Record<string, unknown> {
  return { handicap_current: o.handicap, overunder_current: o.overunder,
    odds_1x2_home_current: o.x12?.home ?? null, odds_1x2_draw_current: o.x12?.draw ?? null, odds_1x2_away_current: o.x12?.away ?? null,
    odds_home_current: hongKong(o.oddsHome), odds_away_current: hongKong(o.oddsAway), odds_over_current: hongKong(o.oddsOver), odds_under_current: hongKong(o.oddsUnder) };
}
