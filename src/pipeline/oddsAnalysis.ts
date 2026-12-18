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
} as const;

export interface Probs { home: number; draw: number; away: number }
export interface Consensus {
  books: number;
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
  const c: Consensus = { books: books.length, handicap: null, oddsHome: null, oddsAway: null, overunder: null, oddsOver: null, oddsUnder: null, probs: null, x12Odds: null, perBookHomeProb: [] };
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

export interface PrevPoint { handicap: number | null; oddsHome: number | null; oddsAway: number | null; homeProb: number | null }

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

export interface Movement {
  smartMoney: string; trap: string; trapped: boolean; upper: "home" | "away" | null; dLine: number | null; dProb: number | null; towards: "home" | "away" | null;
  /** Đã đủ dấu hiệu bẫy theo giá/chấp, chưa xét lực lượng. */
  pattern: boolean; force: ForceState;
}
export const NEED_TWO = "Chua du 2 moc de so sanh";
export const TRAP_LABEL = "[BAY ODDS NHA CAI]";
export const TRAP_EXPLAINED = "Khong phat hien (bien dong do thay doi luc luong)";

/**
 * Biến động giữa hai mốc. KHÔNG có dữ liệu khối lượng cược nên smart_money chỉ là dịch chuyển kèo, không phải tiền thật.
 * R5: chấp giảm >= 0,25 mà giá cửa trên tăng >= 0,06 => dấu hiệu mồi nhử. Chỉ dán [BAY ODDS NHA CAI] (E-04) khi lực lượng KHÔNG đổi
 * giữa hai mốc; lực lượng đổi thì biến động có lý do thật nên không dán. Chưa kiểm được lực lượng (UNKNOWN) vẫn dán, theo hướng an toàn.
 * Hai mốc GĐ2 cách nhau khoảng 1 giờ (T-3h và T-2h), đặc tả ghi 30 phút nên đây là xấp xỉ đã chốt.
 */
export function movement(prev: PrevPoint | null, cur: PrevPoint, force: ForceState = "UNKNOWN"): Movement {
  const none: Movement = { smartMoney: NEED_TWO, trap: NEED_TWO, trapped: false, upper: null, dLine: null, dProb: null, towards: null, pattern: false, force };
  if (!prev) return none;
  const dLine = prev.handicap !== null && cur.handicap !== null ? cur.handicap - prev.handicap : null;
  const dProb = prev.homeProb !== null && cur.homeProb !== null ? cur.homeProb - prev.homeProb : null;
  if (dLine === null && dProb === null) return none;
  const lineMoved = dLine !== null && Math.abs(dLine) >= THRESH_G2.lineMove;
  const probMoved = dProb !== null && Math.abs(dProb) >= THRESH_G2.probMove;
  let smartMoney = "On dinh", towards: "home" | "away" | null = null;
  if (lineMoved || probMoved) {
    const toHome = lineMoved ? dLine! < 0 : dProb! > 0;
    towards = toHome ? "home" : "away";
    smartMoney = toHome ? "[BIEN DONG] Nghieng ve nha" : "[BIEN DONG] Nghieng ve khach";
  }
  let pattern = false, upper: "home" | "away" | null = null;
  if (prev.handicap !== null && cur.handicap !== null && prev.handicap !== 0) {
    const upperHome = prev.handicap < 0;
    upper = upperHome ? "home" : "away";
    const shrank = Math.abs(prev.handicap) - Math.abs(cur.handicap) >= THRESH_G2.lineMove - 1e-9;
    const pPrev = upperHome ? prev.oddsHome : prev.oddsAway, pCur = upperHome ? cur.oddsHome : cur.oddsAway;
    pattern = shrank && pPrev !== null && pCur !== null && pCur - pPrev >= THRESH_G2.trapOddsRise - 1e-9;
  }
  const trapped = pattern && force !== "CHANGED";
  const trap = trapped ? TRAP_LABEL : pattern ? TRAP_EXPLAINED : "Khong phat hien";
  return { smartMoney, trap, trapped, upper: trapped ? upper : null, dLine, dProb, towards, pattern, force };
}
