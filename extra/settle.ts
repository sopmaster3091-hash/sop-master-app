// GD4 (goc + the): tat toan Chap/Tai-Xiu goc va the bang so lieu thuc te. Dung lai settleBet cua engine (dong 1/4, hoa von).
import { settleBet } from "../engine/settle.ts";
import type { BetResult } from "../engine/settle.ts";

/** Quy uoc dem the: vang = 1, do = CARD_RED_WEIGHT. PHAI trung voi cach SBOBET/Saba tinh Tong The; xac nhan truoc khi dung that. Mo hinh (expectedCards) dang cong vang + do moi cai 1. */
export const CARD_RED_WEIGHT = 1;
export const cardCount = (yellow: number, red: number, redWeight = CARD_RED_WEIGHT): number => yellow + red * redWeight;

export interface ExtraPick { kind: "CORNER" | "CARD"; market: "AH" | "OU"; selection: "HOME" | "AWAY" | "OVER" | "UNDER"; line: number }
const RE = /^(CORNER|CARD)_(AH|OU)_(HOME|AWAY|OVER|UNDER)_(-?\d+(?:\.\d+)?)$/;
/** Ma keo (candidateCode) -> thanh phan. Vi du CORNER_OU_OVER_9.5, CARD_AH_HOME_-0.5. */
export function parseExtraCode(code: string): ExtraPick | null {
  const m = RE.exec(code);
  return m ? { kind: m[1] as ExtraPick["kind"], market: m[2] as ExtraPick["market"], selection: m[3] as ExtraPick["selection"], line: Number(m[4]) } : null;
}

export interface Actual { home: number; away: number }
/** null khi khong co so thuc te (khong doan) hoac ma sai. */
export function settleExtra(code: string, actual: { corners?: Actual | null; cards?: Actual | null }): BetResult | null {
  const p = parseExtraCode(code);
  if (!p) return null;
  const a = p.kind === "CORNER" ? actual.corners : actual.cards;
  if (!a || !Number.isFinite(a.home) || !Number.isFinite(a.away)) return null;
  return settleBet(p.market, p.selection, p.line, a.home, a.away);
}
