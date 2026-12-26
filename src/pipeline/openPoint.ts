// Kèo mở GĐ1 (baseline_scans, cột *_opening) đổi về cùng kiểu với kèo GĐ2 để so sánh: chấp/xác suất nhà. Hàm thuần.
// Chấp lưu kiểu Hồng Kông (thập phân trừ 1) nên cộng 1 để về thập phân. 1X2 mở bỏ biên thành xác suất nhà. Thiếu cột nào thì để null, không đoán.
import { devigProportional } from "../../engine/index.ts";
import type { PrevPoint } from "./oddsAnalysis.ts";

const num = (x: unknown): number | null => { if (x === null || x === undefined || x === "") return null; const n = Number(x); return Number.isFinite(n) ? n : null; };

export function openPointOf(b: Record<string, unknown>): PrevPoint | null {
  const handicap = num(b.handicap_opening);
  const hkH = num(b.odds_home_opening), hkA = num(b.odds_away_opening);
  const h = num(b.odds_1x2_home_opening), d = num(b.odds_1x2_draw_opening), a = num(b.odds_1x2_away_opening);
  const homeProb = h !== null && d !== null && a !== null && h > 1 && d > 1 && a > 1 ? devigProportional([h, d, a])[0] : null;
  if (handicap === null && homeProb === null) return null;
  return { handicap, oddsHome: hkH === null ? null : hkH + 1, oddsAway: hkA === null ? null : hkA + 1, homeProb };
}
