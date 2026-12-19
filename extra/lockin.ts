// GD3 (goc + the): ghep ung vien goc/the vao danh sach truoc assignTiers (cung Edge 3%/2% + san odds 1.85/1.75), kem nhan E-08 va xem xet Tai goc theo SP_Edge.
import { THRESHOLDS } from "../engine/devig.ts";
import { CCRI_THRESHOLD } from "../engine/ccri.ts";
import { candidateCode } from "../engine/market.ts";
import type { ExtraCandidate } from "./cornersCards.ts";

/** Danh sach gop cho assignTiers. Bo ung vien hong (so khong huu han) de khong lam hong xep hang. */
export function mergeCandidates<T extends { edge: number; pFinal: number; odds: number }>(base: T[], extra: ExtraCandidate[]): (T | ExtraCandidate)[] {
  const ok = (c: { edge: number; pFinal: number; odds: number }) => [c.edge, c.pFinal, c.odds].every(Number.isFinite);
  return [...base.filter(ok), ...extra.filter(ok)];
}

const code = (c: ExtraCandidate): string => candidateCode(c as never);
export interface ExtraLockinInfo { codes: string[]; labels: string[]; spCorner: { market_code: string; edge: number; odds: number; meets_tier2: boolean } | null }

/** E-08: CCRI >= 7.5 -> nhan canh bao + goi y ung vien the tot nhat neu du Edge Tang 2 va san odds. SP: neu SP_Edge xem xet thi neu ung vien Tai goc tot nhat (khong tu mo lenh). */
export function extraLockinInfo(i: { ccri: number | null; spReview: boolean; cands: ExtraCandidate[] }): ExtraLockinInfo {
  const codes: string[] = [], labels: string[] = [];
  const best = (f: (c: ExtraCandidate) => boolean): ExtraCandidate | null => i.cands.filter(f).sort((a, b) => b.edge - a.edge)[0] ?? null;
  if (i.ccri !== null && i.ccri >= CCRI_THRESHOLD) {
    codes.push("E-08"); labels.push("[CANH BAO KEO THE VALUE]");
    const b = best((c) => c.market === "CARD_OU" || c.market === "CARD_AH");
    if (b && b.edge >= THRESHOLDS.tier2Edge && b.odds >= THRESHOLDS.tier2MinOdds) labels.push(`Goi y the: ${code(b)} (Edge ${(b.edge * 100).toFixed(1)}%, odds ${b.odds})`);
  }
  let spCorner: ExtraLockinInfo["spCorner"] = null;
  if (i.spReview) {
    const o = best((c) => c.market === "CORNER_OU" && c.selection === "OVER");
    if (o) spCorner = { market_code: code(o), edge: o.edge, odds: o.odds, meets_tier2: o.edge >= THRESHOLDS.tier2Edge && o.odds >= THRESHOLDS.tier2MinOdds };
    labels.push(o ? `[SP_EDGE XEM XET] Tai goc tot nhat ${code(o)}` : "[SP_EDGE XEM XET] chua co gia goc de xem xet");
  }
  return { codes, labels, spCorner };
}
