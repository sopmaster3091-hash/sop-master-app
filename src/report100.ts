// Bao cao moi 100 tran da kiem toan: ti le thang theo so keo, khoi moi va cong don, theo tung loai keo (mail tu chay-gd4b). Coin mo phong.
export interface Bet { code: string; result: string; pnl: number }
export interface Audit100 { match_id: string; audit_payload: { results?: Bet[]; tier4_score?: Bet } | null }
export interface Outcome { market: string; model_prob: number; market_prob: number | null; result: string | null }
export const BLOCK = 100;
export const MIN_BETS = 30;      // duoi muc nay chua du de ket luan mot loai keo
export const MIN_LEARN = 100;    // so cua toi thieu de de xuat trong so mo hinh

const MARKETS: [string, string][] = [["1X2", "1X2"], ["AH", "Chấp"], ["OU", "Tài/Xỉu"], ["CORNER_AH", "Chấp góc"], ["CORNER_OU", "Tài/Xỉu góc"], ["CARD_AH", "Chấp thẻ"], ["CARD_OU", "Tài/Xỉu thẻ"]];
const marketOf = (code: string): string => MARKETS.map((m) => m[0]).sort((a, b) => b.length - a.length).find((m) => code.startsWith(`${m}_`)) ?? "KHAC";

interface Sum { n: number; win: number; loss: number; pnl: number }
/** Thang nua tinh la thang, thua nua tinh la thua; keo hoa khong tinh vao ti le. */
function sum(bets: Bet[]): Sum {
  return { n: bets.length, win: bets.filter((b) => /WIN/.test(b.result)).length, loss: bets.filter((b) => /LOSE/.test(b.result)).length, pnl: bets.reduce((a, b) => a + Number(b.pnl ?? 0), 0) };
}
const rate = (s: Sum): string => (s.win + s.loss ? `${((100 * s.win) / (s.win + s.loss)).toFixed(1)}%` : "-");
const sign = (x: number): string => (x > 0 ? "+" : "") + x.toFixed(2);
const show = (s: Sum): string => `${s.n} kèo, thắng ${s.win}, thua ${s.loss}, hòa ${s.n - s.win - s.loss}, tỉ lệ ${rate(s)}, ${sign(s.pnl)} coin`;

const singles = (rows: Audit100[]): Bet[] => rows.flatMap((r) => r.audit_payload?.results ?? []);
const scores = (rows: Audit100[]): Bet[] => rows.flatMap((r) => (r.audit_payload?.tier4_score ? [r.audit_payload.tier4_score] : []));

/** Trong so mo hinh w trong p = w*mo_hinh + (1-w)*nha_cai co Brier nho nhat. Chi de xuat, khong tu doi. */
export function bestWeight(rows: Outcome[], market: string): { n: number; w: number } | null {
  let n = 0, up = 0, down = 0;
  for (const r of rows) {
    const y = r.result === "WIN" ? 1 : r.result === "LOSE" ? 0 : null;
    if (r.market !== market || y === null || r.market_prob === null) continue;
    const k = Number(r.market_prob), d = Number(r.model_prob) - k;
    n++; up += (y - k) * d; down += d * d;
  }
  return n >= MIN_LEARN && down > 0 ? { n, w: Math.min(1, Math.max(0, up / down)) } : null;
}

/** So khoi 100 tran theo thu tu ngay (dau match_id). sent = so khoi da gui; null = chua du khoi moi. */
export function report100(rows: Audit100[], sent: number, outcomes: Outcome[] = []): { block: number; text: string } | null {
  const sorted = [...rows].sort((a, b) => a.match_id.localeCompare(b.match_id));
  if (sorted.length < (sent + 1) * BLOCK) return null;
  const upto = (sent + 1) * BLOCK, part = sorted.slice(sent * BLOCK, upto), all = sorted.slice(0, upto);
  const history = Array.from({ length: sent + 1 }, (_, i) => `• Trận ${i * BLOCK + 1}–${(i + 1) * BLOCK}: ${show(sum(singles(sorted.slice(i * BLOCK, (i + 1) * BLOCK))))}`);
  const byMarket = [...MARKETS, ["KHAC", "Khác"] as [string, string]].flatMap(([code, name]) => {
    const now = sum(singles(part).filter((b) => marketOf(b.code) === code)), cum = sum(singles(all).filter((b) => marketOf(b.code) === code));
    if (!cum.n) return [];
    // Danh gia theo lai/lo, khong theo ti le: ti le 48% voi odds cao van co the lai.
    const verdict = cum.win + cum.loss < MIN_BETS ? "chưa đủ mẫu" : cum.pnl < 0 ? "CẦN SỬA (đang lỗ)" : "ổn";
    const w = bestWeight(outcomes, code);
    return [`• ${name} → ${verdict}\n  100 trận này: ${show(now)}\n  Cộng dồn: ${show(cum)}${w ? `\n  Đề xuất trọng số mô hình: ${w.w.toFixed(2)} (đang 0.30, tính trên ${w.n} cửa)` : ""}`];
  });
  const text = [`📊 SOP Master – Đã kiểm toán ${upto} trận`, "", "Kèo đơn Tầng 1 + 2:", ...history, `• TỔNG ${upto} trận: ${show(sum(singles(all)))}`, "",
    "Theo loại kèo:", ...byMarket, "", `Tỷ số chính xác (tính riêng): ${show(sum(scores(all)))}`, "",
    "Thắng nửa tính là thắng, thua nửa tính là thua, hòa không tính vào tỉ lệ. Đề xuất chỉ để bạn duyệt, app không tự đổi thuật toán.",
    "Coin mô phỏng, chỉ là dự đoán, không nhận cược thật."].join("\n");
  return { block: sent + 1, text };
}
