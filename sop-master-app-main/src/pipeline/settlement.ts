// Tất toán cược Tầng 1, Tầng 2 và vé xiên theo tỷ số FT. Dùng chung cho GĐ4a (tầng đơn) và GĐ4b (xiên + hoàn tất).
import { betPnl, parlayPnl, settleBet } from "../../engine/index.ts";
import type { BetResult } from "../../engine/index.ts";
import type { LockinRow, ParlayLegRow, ParlayTicketRow } from "../repo.ts";

export function parseCandidateCode(code: string): { market: "1X2" | "AH" | "OU"; selection: string; line: number | null } | null {
  const [m, sel, line] = code.split("_");
  if ((m !== "1X2" && m !== "AH" && m !== "OU") || !sel) return null;
  const ln = line === undefined ? null : Number(line);
  if (m !== "1X2" && (ln === null || !Number.isFinite(ln))) return null;
  return { market: m, selection: sel, line: ln };
}

export interface PickJson { market: "1X2" | "AH" | "OU"; selection: string; line: number | null; odds: number; stake: number }
const asPick = (j: unknown): PickJson | null => {
  const o = j as PickJson | null;
  return o && typeof o === "object" && o.market && o.selection && Number.isFinite(Number(o.odds)) && Number.isFinite(Number(o.stake)) ? o : null;
};

export interface SingleSettlement { tier1: number | null; tier2: number | null; results: { tier: 1 | 2; result: BetResult; pnl: number; pick: PickJson }[]; totalStake: number }

/** Chỉ tất toán khi đã FINAL_LOCKED: kèo chưa chốt chưa phải lệnh cược. */
export function settleSingles(lock: LockinRow | undefined, ftH: number, ftA: number): SingleSettlement {
  const out: SingleSettlement = { tier1: null, tier2: null, results: [], totalStake: 0 };
  if (!lock || lock.execution_status !== "FINAL_LOCKED") return out;
  for (const [tier, raw] of [[1, lock.tier1_line_odds_stakes], [2, lock.tier2_line_odds_stakes]] as const) {
    const p = asPick(raw);
    if (!p || p.stake <= 0) continue;
    const result = settleBet(p.market, p.selection, p.line, ftH, ftA);
    const pnl = betPnl(result, Number(p.odds), Number(p.stake));
    out.results.push({ tier, result, pnl, pick: p });
    out.totalStake += Number(p.stake);
    if (tier === 1) out.tier1 = pnl; else out.tier2 = pnl;
  }
  return out;
}

export interface TicketSettlement { ticket: ParlayTicketRow; pnl: number; legResults: { match_id: string; result: BetResult }[] }

/** Tất toán vé xiên LOCKED khi mọi chân đã có tỷ số. Chưa đủ tỷ số thì trả null. */
export function settleTicket(t: ParlayTicketRow, legs: ParlayLegRow[], scores: Map<string, { h: number; a: number }>): TicketSettlement | null {
  if (t.status !== "LOCKED") return null;
  const mine = legs.filter((l) => l.ticket_id === t.ticket_id);
  const legResults: { match_id: string; result: BetResult; odds: number }[] = [];
  for (const l of mine) {
    const sc = scores.get(l.match_id), c = parseCandidateCode(l.market_code);
    if (!sc || !c) return null;
    legResults.push({ match_id: l.match_id, result: settleBet(c.market, c.selection, c.line, sc.h, sc.a), odds: Number(l.odds) });
  }
  if (legResults.length === 0) return null;
  return { ticket: t, pnl: parlayPnl(legResults, Number(t.stake_coin ?? 0)), legResults: legResults.map(({ match_id, result }) => ({ match_id, result })) };
}
