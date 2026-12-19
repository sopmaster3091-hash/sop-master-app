// GD3 (goc/the): ghep ung vien goc/the vao danh sach ung vien thuong, nhan E-08 (CCRI cao), goi y Tai goc theo SP_Edge.
// Ham thuan, khong goi mang. Khong import tu src/ de tranh vong phu thuoc (src/pipeline/sideMarkets.ts goi vao day).
import { THRESHOLDS } from "../engine/devig.ts";
import { rule_checkCcri } from "../engine/rules.ts";
import { candidateCode } from "../engine/market.ts";
import type { ExtraCandidate } from "./cornersCards.ts";

const finiteCand = (c: { edge: number; odds: number; pFinal: number }): boolean =>
  Number.isFinite(c.edge) && Number.isFinite(c.odds) && Number.isFinite(c.pFinal);

/** Gop ung vien thuong (1X2, Chap, Tai/Xiu ban thang) voi ung vien goc/the de dua vao assignTiers.
 *  Bo ung vien co so khong huu han (NaN/Infinity) de khong lam hong viec xep Tang. */
export function mergeCandidates<T extends { edge: number; odds: number; pFinal: number }>(base: T[], extra: ExtraCandidate[]): Array<T | ExtraCandidate> {
  return [...base, ...extra].filter(finiteCand);
}

export interface SpCorner { market_code: string; edge: number; odds: number; meets_tier2: boolean }
export interface ExtraLockinInfo { codes: string[]; labels: string[]; spCorner: SpCorner | null }

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
const bestOver = (cands: ExtraCandidate[], market: "CORNER_OU" | "CARD_OU"): ExtraCandidate | null =>
  cands.filter((c) => c.market === market && c.selection === "OVER" && finiteCand(c)).sort((a, b) => b.edge - a.edge)[0] ?? null;

/** Nhan GD3 cho goc/the. Chi tham khao: khong tu mo lenh.
 *  - CCRI >= nguong -> E-08 + [CANH BAO KEO THE VALUE] (+ goi y Tai the tot nhat neu co gia the).
 *  - SP_Edge xem xet (spReview) -> goi y Tai goc tot nhat, kem co meets_tier2 (Edge >= 2% va odds >= 1.75).
 *  Khong co du lieu thi tra rong, khong doan. */
export function extraLockinInfo(i: { ccri: number | null; spReview: boolean; cands: ExtraCandidate[] }): ExtraLockinInfo {
  const codes: string[] = [], labels: string[] = [];
  let spCorner: SpCorner | null = null;

  const e08 = i.ccri !== null && Number.isFinite(i.ccri) ? rule_checkCcri(i.ccri) : null;
  if (e08) {
    codes.push(e08.code); labels.push(e08.label);
    const card = bestOver(i.cands, "CARD_OU");
    if (card) labels.push(`Goi y the: ${candidateCode(card)} (odds ${card.odds.toFixed(2)}, Edge ${pct(card.edge)})`);
  }

  if (i.spReview) {
    const corner = bestOver(i.cands, "CORNER_OU");
    if (corner) {
      const code = candidateCode(corner);
      spCorner = { market_code: code, edge: corner.edge, odds: corner.odds,
        meets_tier2: corner.edge >= THRESHOLDS.tier2Edge && corner.odds >= THRESHOLDS.tier2MinOdds };
      labels.push(`[SP_EDGE XEM XET] Tai goc tot nhat ${code} (odds ${corner.odds.toFixed(2)}, Edge ${pct(corner.edge)}${spCorner.meets_tier2 ? ", dat nguong Tang 2" : ", chua dat nguong Tang 2"}) - chi tham khao`);
    } else {
      labels.push("[SP_EDGE XEM XET] chua co gia goc de xem xet Tai goc (thieu gia hoac ky vong GD1)");
    }
  }
  return { codes, labels, spCorner };
}
