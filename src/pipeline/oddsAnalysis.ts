// GD2: gom kèo nhiều nhà cái thành một dòng "đồng thuận", dựng đầu vào thị trường cho engine, tính tín hiệu biến động.
// Hàm thuần, dễ kiểm thử. Ngưỡng ở THRESH_G2 là KHỞI ĐIỂM, chỉnh sau khi có dữ liệu thật. Ngưỡng bẫy odds 0,06 theo đặc tả.
import { devigProportional } from "../../engine/index.ts";
import type { MarketInput } from "../../engine/index.ts";
import type { BookOdds, InjuryItem } from "../providers/types.ts";

export const THRESH_G2 = {
  lineMove: 0.25,          // chấp dịch từ 0,25 trở lên coi là có biến động
  probMove: 0.02,          // xác suất thị trường của đội nhà đổi từ 2 điểm %
  trapOddsRise: 0.06,      // R5: giá cửa trên tăng từ 0,06 (thập phân) khi chấp giảm. Chênh lệch giá nên cùng giá trị ở kiểu HK hay thập phân
  crossCheckSpread: 0.05,  // chênh xác suất nhà giữa các nhà cái tối đa 5 điểm % thì coi là khớp
  lineConfirmProb: 0.01,   // chấp nhích 1 nấc (0,25) chỉ tính là dịch chuyển khi xác suất 1X2 cùng chiều từ 1 điểm %; không thì là đổi dòng chính, giá bù lại
  openProbMove: 0.03,      // so với kèo mở GĐ1 (nguồn khác nguồn GĐ2) nên ngưỡng xác suất rộng hơn cửa sổ 1 giờ
  // Dòng tiền moneyway 1X2 (Betfair), nhóm Top 5 + cúp châu Âu (đúng phạm vi của app). Các số lấy từ hướng dẫn tham khảo, CHƯA backtest: coi là khởi điểm, hiệu chuẩn sau.
  flowMinTotal: 100000,    // tổng tiền khớp tối thiểu ở mốc 3 đến 6 giờ trước trận (khung 60 phút trước trận cần 400.000 trở lên)
  flowConcentration: 0.80, // một cửa chiếm trên 80% tiền khớp mới tính là tập trung
  flowPpMin: 0.05,         // pp = tỷ trọng tiền trừ xác suất ngầm định của giá; phải dương rõ rệt
  flowPpHeavy: 0.15,       // cửa thắng thấp (xác suất ngầm định từ 0,70, odds khoảng 1.25 đến 1.35) tự nhiên hút 85 đến 92% nên cần pp từ +15
  heavyFavProb: 0.70,
  flowMove: 0.05,          // hoặc tỷ trọng tiền của một cửa đổi từ 5 điểm % giữa hai mốc
  juiceDrop: 0.10,         // giá ăn cửa đó hạ từ 0,10 trên CÙNG dòng chấp (vd 0.95 xuống 0.85) = nhà cái chịu hạ giá
} as const;

export interface Probs { home: number; draw: number; away: number }
export interface Consensus {
  books: number;
  names: string[];                    // tên nhà cái đã dùng (để biết hai mốc có cùng nguồn không)
  handicap: number | null; oddsHome: number | null; oddsAway: number | null;
  overunder: number | null; oddsOver: number | null; oddsUnder: number | null;
  probs: Probs | null;                // 1X2 đã bỏ biên, trung bình các nhà cái
  x12Odds: Probs | null;              // giá 1X2 trung bình (giá nhận cược)
  perBookHomeProb: number[];
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };

/** Dòng chính của một nhà cái = dòng có hai giá gần nhau nhất. */
export function mainAh(b: BookOdds) { return [...b.ah].sort((x, y) => Math.abs(x.home - x.away) - Math.abs(y.home - y.away))[0] ?? null; }
export function mainOu(b: BookOdds) { return [...b.ou].sort((x, y) => Math.abs(x.over - x.under) - Math.abs(y.over - y.under))[0] ?? null; }

export function buildConsensus(books: BookOdds[]): Consensus {
  const c: Consensus = { books: books.length, names: books.map((b) => b.name).sort(), handicap: null, oddsHome: null, oddsAway: null, overunder: null, oddsOver: null, oddsUnder: null, probs: null, x12Odds: null, perBookHomeProb: [] };
  const ahs = books.map(mainAh).filter((x): x is NonNullable<typeof x> => x !== null);
  if (ahs.length) {
    c.handicap = median(ahs.map((x) => x.line));
    const at = ahs.filter((x) => x.line === c.handicap);
    c.oddsHome = mean(at.map((x) => x.home)); c.oddsAway = mean(at.map((x) => x.away));
  }
  const ous = books.map(mainOu).filter((x): x is NonNullable<typeof x> => x !== null);
  if (ous.length) {
    c.overunder = median(ous.map((x) => x.line));
    const at = ous.filter((x) => x.line === c.overunder);
    c.oddsOver = mean(at.map((x) => x.over)); c.oddsUnder = mean(at.map((x) => x.under));
  }
  const withX = books.filter((b) => b.x12);
  if (withX.length) {
    const ps = withX.map((b) => devigProportional([b.x12!.home, b.x12!.draw, b.x12!.away]));
    c.probs = { home: mean(ps.map((p) => p[0])), draw: mean(ps.map((p) => p[1])), away: mean(ps.map((p) => p[2])) };
    c.x12Odds = { home: mean(withX.map((b) => b.x12!.home)), draw: mean(withX.map((b) => b.x12!.draw)), away: mean(withX.map((b) => b.x12!.away)) };
    c.perBookHomeProb = ps.map((p) => p[0]);
  }
  return c;
}

/** Hai mốc cùng nguồn kèo? Mốc cũ chưa ghi tên nhà cái (dữ liệu trước khi có book_names) thì coi là cùng, không bỏ oan. */
export const sameSources = (prevNames: string[] | null, curNames: string[]): boolean => prevNames === null || prevNames.join("|") === curNames.join("|");

export function marketInput(c: Consensus): MarketInput {
  const m: MarketInput = {};
  if (c.probs && c.x12Odds) m.x12 = { odds: c.x12Odds, probs: c.probs };
  if (c.handicap !== null && c.oddsHome !== null && c.oddsAway !== null) m.ah = { line: c.handicap, home: c.oddsHome, away: c.oddsAway };
  if (c.overunder !== null && c.oddsOver !== null && c.oddsUnder !== null) m.ou = { line: c.overunder, over: c.oddsOver, under: c.oddsUnder };
  return m;
}

export type CrossCheck = "KHOP" | "LECH" | "MOT_NGUON" | "KHONG_CO_1X2";
export function crossCheck(c: Consensus): CrossCheck {
  if (c.perBookHomeProb.length === 0) return "KHONG_CO_1X2";
  if (c.perBookHomeProb.length < 2) return "MOT_NGUON";
  const spread = Math.max(...c.perBookHomeProb) - Math.min(...c.perBookHomeProb);
  return spread <= THRESH_G2.crossCheckSpread ? "KHOP" : "LECH";
}

export interface PrevPoint { handicap: number | null; oddsHome: number | null; oddsAway: number | null; homeProb: number | null; awayProb?: number | null }

/** Lực lượng giữa hai mốc: NONE = đã kiểm và không đổi, CHANGED = có người vắng mặt thêm/bớt, UNKNOWN = chưa kiểm được. */
export type ForceState = "NONE" | "CHANGED" | "UNKNOWN";
export interface ForceCheck { state: ForceState; added: string[]; removed: string[] }

/** Khóa ổn định cho mỗi cầu thủ vắng: đội + id (hoặc tên). Đã sắp xếp để so sánh hai mốc. */
export function injuryKeys(items: InjuryItem[]): string[] {
  return [...new Set(items.map((i) => `${i.teamName}|${i.playerId ?? i.playerName}`))].sort();
}

/** So danh sách vắng mặt mốc trước với mốc này. Thiếu một trong hai thì không kết luận (UNKNOWN), không đoán. */
export function diffForce(prev: string[] | null | undefined, cur: string[] | null | undefined): ForceCheck {
  if (!prev || !cur) return { state: "UNKNOWN", added: [], removed: [] };
  const p = new Set(prev), c = new Set(cur);
  const added = cur.filter((k) => !p.has(k)), removed = prev.filter((k) => !c.has(k));
  return { state: added.length || removed.length ? "CHANGED" : "NONE", added, removed };
}

export type MoveConfidence = "CONFIRMED" | "TREND" | "SOLID_WINDOW" | "WEAK" | "CONFLICT" | "NONE";
/** Dòng tiền thật (moneyway: % tiền khớp theo 1X2) tại hai mốc. Chỉ có khi có nguồn khối lượng; thiếu thì bỏ qua, không đoán. */
export interface FlowPoint { total: number; home: number; draw: number; away: number }
export interface MoneyFlow { cur: FlowPoint; prev: FlowPoint | null; source: string }

export interface Movement {
  smartMoney: string; trap: string; trapped: boolean; upper: "home" | "away" | null; dLine: number | null; dProb: number | null; towards: "home" | "away" | null;
  /** Đã đủ dấu hiệu bẫy theo giá/chấp, chưa xét lực lượng. */
  pattern: boolean; force: ForceState;
  /** CONFIRMED: cửa sổ 1 giờ cùng chiều kèo mở GĐ1. TREND: chỉ kèo mở dịch chuyển. SOLID_WINDOW: chưa có kèo mở, cửa sổ đủ mạnh. WEAK/CONFLICT: không dùng để lọc Tầng 2. */
  confidence: MoveConfidence;
  openDLine: number | null; openDProb: number | null; flowDir: "home" | "away" | null; flowUsed: boolean;
  /** Nhà cái hạ giá ăn một cửa từ 0,10 trên cùng dòng chấp. Tiền và hạ giá cùng cửa = đồng thuận. */
  juiceDrop: "home" | "away" | null;
  /** Mẫu mồi nhử (chấp giảm, giá cửa trên tăng) lại có tiền thật dồn vào đúng cửa trên: tiền đám đông bị dụ. */
  trapFlow: boolean;
}
export const NEED_TWO = "Chua du 2 moc de so sanh";
export const TRAP_LABEL = "[BAY ODDS NHA CAI]";
export const TRAP_EXPLAINED = "Khong phat hien (bien dong do thay doi luc luong)";
export const CONFLICT_LABEL = "Bien dong nguoc chieu (chua ket luan)";
const EPS = 1e-9;
type Dir = "home" | "away";
const side = (d: Dir) => (d === "home" ? "nha" : "khach");

/** Hướng dịch chuyển giữa hai điểm, có chặn đổi dòng chính. Chấp nhích 1 nấc mà giá bù lại (xác suất 1X2 gần như đứng yên) không phải dịch chuyển:
 *  ví dụ -0,5 @2.13 sang -0,25 @1.82 là cùng một mức giá, chỉ khác dòng được chọn làm dòng chính. */
export function moveDir(dLine: number | null, dProb: number | null, probThreshold: number): { dir: Dir | null; solid: boolean } {
  let L: Dir | null = null;
  if (dLine !== null && Math.abs(dLine) >= THRESH_G2.lineMove - EPS) {
    const lineDir: Dir = dLine < 0 ? "home" : "away";
    if (Math.abs(dLine) >= 0.5 - EPS) L = lineDir;
    else if (dProb !== null && Math.abs(dProb) >= THRESH_G2.lineConfirmProb - EPS && (dProb > 0) === (lineDir === "home")) L = lineDir;
  }
  const P: Dir | null = dProb !== null && Math.abs(dProb) >= probThreshold - EPS ? (dProb > 0 ? "home" : "away") : null;
  if (L && P) return L === P ? { dir: L, solid: true } : { dir: null, solid: false };
  if (L) return { dir: L, solid: Math.abs(dLine!) >= 0.5 - EPS };
  if (P) return { dir: P, solid: false };
  return { dir: null, solid: false };
}

/** Hướng dòng tiền thật. Cần tổng khớp đủ lớn. Hai cách, chặn đám đông cửa trên:
 *  (1) Tập trung: một cửa chiếm trên 80% VÀ pp (tỷ trọng tiền trừ xác suất ngầm định của giá) đủ dương; cửa thắng thấp cần pp từ +15. Chưa biết xác suất ngầm định thì không dùng cách này.
 *  (2) Dịch chuyển: tỷ trọng tiền nhà so với khách đổi từ 5 điểm % giữa hai mốc (cả hai mốc đủ tổng khớp).
 *  Hai cách ra hai hướng khác nhau thì không kết luận. Tiền nghiêng cửa trên tự nhiên chỉ có giá trị khi giá cũng đi cùng chiều (xem movement). */
export function flowDirection(f: MoneyFlow | null | undefined, cur: PrevPoint | null = null): Dir | null {
  if (!f || !(f.cur.total >= THRESH_G2.flowMinTotal)) return null;
  let conc: Dir | null = null;
  for (const d of ["home", "away"] as const) {
    const share = f.cur[d];
    if (!(share >= THRESH_G2.flowConcentration)) continue;
    const implied = d === "home" ? cur?.homeProb : cur?.awayProb;
    if (implied === null || implied === undefined) continue;
    if (share - implied >= (implied >= THRESH_G2.heavyFavProb ? THRESH_G2.flowPpHeavy : THRESH_G2.flowPpMin) - EPS) conc = d;
  }
  let delta: Dir | null = null;
  if (f.prev && f.prev.total >= THRESH_G2.flowMinTotal) {
    const dd = (f.cur.home - f.prev.home) - (f.cur.away - f.prev.away);
    if (Math.abs(dd) >= THRESH_G2.flowMove - EPS) delta = dd > 0 ? "home" : "away";
  }
  if (conc && delta && conc !== delta) return null;
  return conc ?? delta;
}

/**
 * Tín hiệu dịch chuyển giữa các mốc. Smart Money KHÔNG phải tiền thật trừ khi có dòng tiền moneyway (flow).
 * Thứ tự: (1) so cửa sổ 1 giờ (T-3h với T-2h) và so kèo mở GĐ1 với hiện tại, mỗi cái có chặn đổi dòng chính; (2) hai hướng cùng chiều mới là CONFIRMED;
 * (3) dòng tiền thật (nếu có): cùng chiều thì giữ, ngược chiều thì hủy kết luận. `towards` (dùng để lọc Tầng 2) chỉ có khi CONFIRMED, TREND hoặc SOLID_WINDOW.
 * R5: chấp giảm >= 0,25 mà giá cửa trên tăng >= 0,06 => dấu hiệu mồi nhử. Chỉ dán [BAY ODDS NHA CAI] (E-04) khi lực lượng KHÔNG đổi giữa hai mốc;
 * chưa kiểm được lực lượng (UNKNOWN) vẫn dán, theo hướng an toàn. Hai mốc GĐ2 cách nhau khoảng 1 giờ (T-3h và T-2h).
 */
export function movement(prev: PrevPoint | null, cur: PrevPoint, force: ForceState = "UNKNOWN", open: PrevPoint | null = null, flow: MoneyFlow | null = null): Movement {
  const none: Movement = { smartMoney: NEED_TWO, trap: NEED_TWO, trapped: false, upper: null, dLine: null, dProb: null, towards: null, pattern: false, force,
    confidence: "NONE", openDLine: null, openDProb: null, flowDir: null, flowUsed: false, juiceDrop: null, trapFlow: false };
  const diff = (a: PrevPoint | null) => ({
    dLine: a && a.handicap !== null && cur.handicap !== null ? cur.handicap - a.handicap : null,
    dProb: a && a.homeProb !== null && cur.homeProb !== null ? cur.homeProb - a.homeProb : null,
  });
  const w = diff(prev), o = diff(open);
  const hasWin = w.dLine !== null || w.dProb !== null, hasOpen = o.dLine !== null || o.dProb !== null;
  if (!hasWin && !hasOpen) return none;

  const win = hasWin ? moveDir(w.dLine, w.dProb, THRESH_G2.probMove) : { dir: null, solid: false };
  const op = hasOpen ? moveDir(o.dLine, o.dProb, THRESH_G2.openProbMove) : { dir: null, solid: false };
  let confidence: MoveConfidence = "NONE", dir: Dir | null = null;
  if (win.dir && op.dir) { if (win.dir === op.dir) { confidence = "CONFIRMED"; dir = win.dir; } else confidence = "CONFLICT"; }
  else if (op.dir) { confidence = "TREND"; dir = op.dir; }
  else if (win.dir) {
    if (!hasOpen && win.solid) { confidence = "SOLID_WINDOW"; dir = win.dir; }   // chưa có kèo mở: cửa sổ đủ mạnh thì vẫn dùng
    else confidence = "WEAK";                                                    // kèo mở không đổi hoặc cửa sổ yếu: chưa xác nhận
  }
  let juiceDrop: Dir | null = null;
  if (prev && prev.handicap !== null && prev.handicap === cur.handicap && prev.oddsHome !== null && prev.oddsAway !== null && cur.oddsHome !== null && cur.oddsAway !== null) {
    const dh = prev.oddsHome - cur.oddsHome >= THRESH_G2.juiceDrop - EPS, da = prev.oddsAway - cur.oddsAway >= THRESH_G2.juiceDrop - EPS;
    juiceDrop = dh && !da ? "home" : da && !dh ? "away" : null;
  }
  const fdir = flowDirection(flow, cur);
  let flowUsed = false;
  if (fdir) {
    flowUsed = true;
    if (dir && fdir !== dir) { confidence = "CONFLICT"; dir = null; }            // tiền thật đi ngược giá
    else if (dir && fdir === dir) { /* tiền và giá cùng chiều: giữ nguyên mức tin cậy */ }
    else if (confidence === "WEAK" && win.dir === fdir) { confidence = "CONFIRMED"; dir = fdir; }   // giá nhích nhẹ + tiền thật cùng cửa
    else if (juiceDrop === fdir && (confidence === "NONE" || confidence === "WEAK")) { confidence = "CONFIRMED"; dir = fdir; }  // tiền thật + nhà cái hạ giá ăn: đồng thuận
    else if (confidence === "NONE") confidence = "WEAK";
  }
  const weakDir = confidence === "WEAK" ? (win.dir ?? fdir) : null;
  const smartMoney = confidence === "NONE" ? "On dinh"
    : confidence === "CONFLICT" ? CONFLICT_LABEL
    : confidence === "WEAK" ? (weakDir ? `[BIEN DONG NHE] Nghieng nhe ve ${side(weakDir)} (chua xac nhan)` : "On dinh")
    : `[BIEN DONG] Nghieng ve ${side(dir!)}`;

  let pattern = false, upper: Dir | null = null;
  if (prev && prev.handicap !== null && cur.handicap !== null && prev.handicap !== 0) {
    const upperHome = prev.handicap < 0;
    upper = upperHome ? "home" : "away";
    const shrank = Math.abs(prev.handicap) - Math.abs(cur.handicap) >= THRESH_G2.lineMove - 1e-9;
    const pPrev = upperHome ? prev.oddsHome : prev.oddsAway, pCur = upperHome ? cur.oddsHome : cur.oddsAway;
    pattern = shrank && pPrev !== null && pCur !== null && pCur - pPrev >= THRESH_G2.trapOddsRise - 1e-9;
  }
  const trapped = pattern && force !== "CHANGED";
  const trap = trapped ? TRAP_LABEL : pattern ? TRAP_EXPLAINED : "Khong phat hien";
  return { smartMoney, trap, trapped, upper: trapped ? upper : null, dLine: w.dLine, dProb: w.dProb, towards: dir, pattern, force,
    confidence, openDLine: o.dLine, openDProb: o.dProb, flowDir: fdir, flowUsed, juiceDrop, trapFlow: pattern && fdir !== null && fdir === upper };
}
