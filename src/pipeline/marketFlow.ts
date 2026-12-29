// Dong tien theo TUNG thi truong: moc goc (gia mo nha cai) so voi hien tai; 1X2 va Tai/Xiu uu tien tien that (moneyway), chap chi dung bien dong muc va ty le an.
// Nguong chua backtest.
export interface MarketPoint { handicap: number | null; oddsHome: number | null; oddsAway: number | null; overunder: number | null; oddsOver: number | null; oddsUnder: number | null; homeProb: number | null; awayProb: number | null }
export interface MoneyPoint { total: number | null; home: number | null; draw: number | null; away: number | null; totalOu: number | null; over: number | null; under: number | null }
export interface MarketSignal { side: string | null; strength: "strong" | "weak" | null; money: boolean; conflict: boolean }
export interface MarketSignals { x12: MarketSignal; ah: MarketSignal; ou: MarketSignal }
export const FLOW = { line: 0.25, price: 0.10, prob: 0.02, moneyChange: 0.05, moneyOverImplied: 0.15 } as const;

const none: MarketSignal = { side: null, strength: null, money: false, conflict: false };
const sig = (side: string | null, strength: "strong" | "weak"): MarketSignal => (side ? { side, strength, money: false, conflict: false } : none);
const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round((b - a) * 1000) / 1000);

/** Chap / Tai-Xiu: doi muc tu 0,25 = manh; cung muc, gia mot ben giam tu 0,10 = nhe ve ben do. up = ben duoc dat khi muc TANG. */
function lineSignal(d: number | null, da: number | null, db: number | null, a: string, b: string, up: string, down: string): MarketSignal {
  if (d === null) return none;
  if (Math.abs(d) >= FLOW.line - 1e-9) return sig(d > 0 ? up : down, "strong");
  if (d !== 0) return none;
  const fa = da !== null && da <= -FLOW.price + 1e-9, fb = db !== null && db <= -FLOW.price + 1e-9;
  return fa === fb ? none : sig(fa ? a : b, "weak");
}

/** Tien that: ty trong tang tu 5 diem so voi moc dau; chua co moc dau thi ty trong vuot xac suat keo tu 15 diem. */
function moneySide(shares: [string, number | null, number | null | undefined, number | null][]): string | null {
  const xs = shares.flatMap(([side, now, first, prob]) => {
    if (now === null) return [];
    const excess = first != null ? now - first - FLOW.moneyChange : prob !== null ? now - prob - FLOW.moneyOverImplied : -1;
    return excess >= -1e-9 ? [{ side, excess }] : [];
  });
  return xs.sort((p, q) => q.excess - p.excess)[0]?.side ?? null;
}
function withMoney(price: MarketSignal, money: string | null): MarketSignal {
  if (!money) return price;
  if (price.side && price.side !== money) return { side: null, strength: null, money: true, conflict: true };
  return { side: money, strength: "strong", money: true, conflict: false };
}

export function marketSignals(open: MarketPoint | null, cur: MarketPoint, money: { cur: MoneyPoint; first: MoneyPoint | null } | null = null): MarketSignals {
  const o = open;
  const dh = diff(o?.homeProb ?? null, cur.homeProb), da = diff(o?.awayProb ?? null, cur.awayProb);
  let x12 = dh !== null && dh >= FLOW.prob ? sig("home", "weak") : da !== null && da >= FLOW.prob ? sig("away", "weak") : none;
  // handicap: am = nha chap. Muc giam (nha chap sau hon) = tien vao NHA.
  const ah = o ? lineSignal(diff(o.handicap, cur.handicap), diff(o.oddsHome, cur.oddsHome), diff(o.oddsAway, cur.oddsAway), "home", "away", "away", "home") : none;
  let ou = o ? lineSignal(diff(o.overunder, cur.overunder), diff(o.oddsOver, cur.oddsOver), diff(o.oddsUnder, cur.oddsUnder), "over", "under", "over", "under") : none;
  const m = money?.cur, f = money?.first;
  if (m) {
    const ip = (a: number | null, b: number | null) => (a && b ? (1 / a) / (1 / a + 1 / b) : null);
    x12 = withMoney(x12, moneySide([["home", m.home, f?.home, cur.homeProb], ["draw", m.draw, f?.draw, cur.homeProb !== null && cur.awayProb !== null ? 1 - cur.homeProb - cur.awayProb : null], ["away", m.away, f?.away, cur.awayProb]]));
    // Moneyway Tai/Xiu la dong 2.5: chi so voi xac suat keo khi keo hien tai cung la 2.5.
    const same = cur.overunder === 2.5;
    ou = withMoney(ou, moneySide([["over", m.over, f?.over, same ? ip(cur.oddsOver, cur.oddsUnder) : null], ["under", m.under, f?.under, same ? ip(cur.oddsUnder, cur.oddsOver) : null]]));
  }
  return { x12, ah, ou };
}

/** Chuoi Smart Money ma giao dien (lib.js smartMoneyView) doc duoc. null = khong co gi de ghi de. */
export function smartText(s: MarketSignals): string | null {
  const x = s.x12.side, a = s.ah.side;
  if (s.x12.conflict || (x && a && x !== "draw" && x !== a)) return "Bien dong nguoc chieu giua chau Au va chau A";
  const side = a ?? (x === "draw" ? null : x);
  if (!side) return null;
  const strong = (a ? s.ah : s.x12).strength === "strong";
  return `${strong ? "[BIEN DONG]" : "[BIEN DONG NHE]"} tien nghieng ve doi ${side === "home" ? "nha" : "khach"}`;
}

/** Moc goc tu cot *_opening cua baseline_scans (chap, tai/xiu kieu HK; 1X2 thap phan). */
export function openMarketPoint(b: Record<string, unknown>): MarketPoint | null {
  const n = (k: string) => (b[k] === null || b[k] === undefined || b[k] === "" || !Number.isFinite(Number(b[k])) ? null : Number(b[k]));
  const dec = (k: string) => { const v = n(k); return v === null ? null : v + 1; };
  const h = n("odds_1x2_home_opening"), d = n("odds_1x2_draw_opening"), a = n("odds_1x2_away_opening");
  const k = h && d && a ? 1 / h + 1 / d + 1 / a : null;
  const p: MarketPoint = { handicap: n("handicap_opening"), oddsHome: dec("odds_home_opening"), oddsAway: dec("odds_away_opening"), overunder: n("overunder_opening"), oddsOver: dec("odds_over_opening"), oddsUnder: dec("odds_under_opening"), homeProb: k ? 1 / h! / k : null, awayProb: k ? 1 / a! / k : null };
  return p.handicap === null && p.overunder === null && k === null ? null : p;
}
