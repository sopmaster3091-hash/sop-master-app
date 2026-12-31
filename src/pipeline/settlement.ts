// Tất toán cược Tầng 1, Tầng 2 và vé xiên theo tỷ số FT. Dùng chung cho GĐ4a (tầng đơn) và GĐ4b (xiên + hoàn tất).
import { betPnl, parlayPnl, settleBet, settleScore } from "../../engine/index.ts";
import type { BetResult } from "../../engine/index.ts";
import type { LockinRow, ParlayLegRow, ParlayTicketRow } from "../repo.ts";

export type PickMarket = "1X2" | "AH" | "OU" | "CORNER_AH" | "CORNER_OU" | "CARD_AH" | "CARD_OU" | "CS";
export function parseCandidateCode(code: string): { market: PickMarket; selection: string; line: number | null } | null {
  const x = /^(1X2|AH|OU|CORNER_AH|CORNER_OU|CARD_AH|CARD_OU)_([A-Z]+)(?:_(.+))?$/.exec(code);
  if (!x) return null;
  const ln = x[3] === undefined ? null : Number(x[3]);
  if (x[1] !== "1X2" && (ln === null || !Number.isFinite(ln))) return null;
  return { market: x[1] as PickMarket, selection: x[2], line: ln };
}

/** So lieu that sau tran. null = chua co / chua du: keo goc, the khong duoc tat toan. */
export interface Actuals { corners: { home: number; away: number } | null; cardPoints: number | null; cardSides?: { home: number; away: number } | null }

/** Diem the: vang 1, do 2, vang thu hai thanh do 3; chi cau thu da vao san. Can du danh sach ra san (>= 22 nguoi) va it nhat mot su kien, khong thi null. */
export function actualsOf(auditPayload: unknown): Actuals {
  const g = (auditPayload as { g4a?: { cardsSource?: string; corners?: { home?: unknown; away?: unknown } | null; cards?: { player?: string | null; card?: string | null; side?: string | null }[]; minutes?: { player?: string }[] } } | null | undefined)?.g4a;
  const c = g?.corners;
  const corners = c && Number.isFinite(c.home) && Number.isFinite(c.away) ? { home: Number(c.home), away: Number(c.away) } : null;
  const key = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ø/g, "o").replace(/ł/g, "l").trim().split(/\s+/).pop()!;
  // The LiveScore co ca the cua HLV: co du danh sach ra san thi chi tinh cau thu; thieu danh sach thi giu nguyen LiveScore.
  const ls = g?.cardsSource === "livescore";
  if (!g?.cards?.length || (!ls && (g.minutes?.length ?? 0) < 22)) return { corners, cardPoints: null };
  const played = new Set((g.minutes ?? []).flatMap((p) => String(p.player ?? "").split(/\s+/).map(key)));
  const checkPlayed = (g.minutes?.length ?? 0) >= 22;
  const by = new Map<string, { y: number; r: number; yr: number; side: string | null }>();
  for (const e of g.cards) {
    if (!e.player || (checkPlayed && !played.has(key(e.player)))) continue;
    const d = String(e.card ?? "").toLowerCase(), v = by.get(e.player) ?? { y: 0, r: 0, yr: 0, side: e.side ?? null };
    if (/second.?yellow|yellow.?red/.test(d)) v.yr++; else if (/red/.test(d)) v.r++; else if (/yellow/.test(d)) v.y++;
    by.set(e.player, v);
  }
  let cardPoints = 0, known = true;
  const sides = { home: 0, away: 0 };
  for (const v of by.values()) {
    const p = v.yr > 0 || v.y >= 2 ? 3 : v.r > 0 ? 2 + (v.y > 0 ? 1 : 0) : v.y;
    cardPoints += p;
    if (v.side === "home" || v.side === "away") sides[v.side] += p; else if (p > 0) known = false;   // khong ro doi: chap the chua tat toan
  }
  return { corners, cardPoints, cardSides: known ? sides : null };
}

/** Ket qua mot keo; null = chua du so lieu that de tat toan. */
export function settlePick(market: PickMarket, selection: string, line: number | null, ftH: number, ftA: number, act?: Actuals): BetResult | null {
  if (market === "1X2" || market === "AH" || market === "OU") return settleBet(market, selection, line, ftH, ftA);
  if (market === "CS") return settleScore(selection, ftH, ftA);   // ty so chinh xac sau 90 phut (Tang 4)
  if (market === "CARD_OU") return act?.cardPoints == null ? null : settleBet("OU", selection, line, act.cardPoints, 0);
  if (market === "CARD_AH") return act?.cardSides ? settleBet("AH", selection, line, act.cardSides.home, act.cardSides.away) : null;
  return act?.corners ? settleBet(market === "CORNER_AH" ? "AH" : "OU", selection, line, act.corners.home, act.corners.away) : null;
}

export interface PickJson { market: PickMarket; selection: string; line: number | null; odds: number; stake: number }
const asPick = (j: unknown): PickJson | null => {
  const o = j as PickJson | null;
  return o && typeof o === "object" && o.market && o.selection && Number.isFinite(Number(o.odds)) && Number.isFinite(Number(o.stake)) ? o : null;
};

/** Kèo tỷ số Tầng 4 tách RIÊNG: không vào results, totalStake, ROI hay net của Tầng 1/2 (khó trúng, sẽ kéo tỷ lệ của Tầng 1 và 2 xuống). */
export interface ScoreSettlement { result: BetResult; pnl: number; pick: PickJson }
export interface SingleSettlement { tier1: number | null; tier2: number | null; tier4Score: number | null; score: ScoreSettlement | null; results: { tier: 1 | 2; result: BetResult; pnl: number; pick: PickJson }[]; totalStake: number; pending: number }

/** Chỉ tất toán khi đã FINAL_LOCKED: kèo chưa chốt chưa phải lệnh cược. */
export function settleSingles(lock: LockinRow | undefined, ftH: number, ftA: number, act?: Actuals): SingleSettlement {
  const out: SingleSettlement = { tier1: null, tier2: null, tier4Score: null, score: null, results: [], totalStake: 0, pending: 0 };
  if (!lock || lock.execution_status !== "FINAL_LOCKED") return out;
  for (const [tier, raw] of [[1, lock.tier1_line_odds_stakes], [2, lock.tier2_line_odds_stakes]] as const) {
    const p = asPick(raw);
    if (!p || p.stake <= 0) continue;
    const result = settlePick(p.market, p.selection, p.line, ftH, ftA, act);
    if (result === null) { out.pending++; continue; }
    const pnl = betPnl(result, Number(p.odds), Number(p.stake));
    out.results.push({ tier, result, pnl, pick: p });
    out.totalStake += Number(p.stake);
    if (tier === 1) out.tier1 = pnl; else out.tier2 = pnl;
  }
  // Tang 4 ty so chinh xac: tat toan rieng
  const sp = asPick(lock.tier4_score_code_odds_stakes);
  if (sp && sp.stake > 0) {
    const result = settlePick(sp.market, sp.selection, sp.line, ftH, ftA, act);
    if (result !== null) { const pnl = betPnl(result, Number(sp.odds), Number(sp.stake)); out.score = { result, pnl, pick: sp }; out.tier4Score = pnl; }
  }
  return out;
}

export interface TicketSettlement { ticket: ParlayTicketRow; pnl: number; legResults: { match_id: string; result: BetResult }[] }

/** Tất toán vé xiên LOCKED khi mọi chân đã có tỷ số. Chưa đủ tỷ số thì trả null. */
export function settleTicket(t: ParlayTicketRow, legs: ParlayLegRow[], scores: Map<string, { h: number; a: number; act?: Actuals }>): TicketSettlement | null {
  if (t.status !== "LOCKED") return null;
  const mine = legs.filter((l) => l.ticket_id === t.ticket_id);
  const legResults: { match_id: string; result: BetResult; odds: number }[] = [];
  for (const l of mine) {
    const sc = scores.get(l.match_id), c = parseCandidateCode(l.market_code);
    if (!sc || !c) return null;
    const result = settlePick(c.market, c.selection, c.line, sc.h, sc.a, sc.act);
    if (result === null) return null;
    legResults.push({ match_id: l.match_id, result, odds: Number(l.odds) });
  }
  if (legResults.length === 0) return null;
  return { ticket: t, pnl: parlayPnl(legResults, Number(t.stake_coin ?? 0)), legResults: legResults.map(({ match_id, result }) => ({ match_id, result })) };
}
