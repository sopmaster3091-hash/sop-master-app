// Ghep xien Tang 3 (2-3 chan) va Tang 4 (4-6 chan) tu cac chan du dieu kien. Quy tac: engine/parlay.ts (checkParlay).
import { checkParlay, grossOdds, totalEdge } from "./parlay.ts";
import type { Leg } from "./parlay.ts";

export interface PoolLeg extends Leg { marketCode: string }
export interface Ticket { tier: 3 | 4; legs: PoolLeg[]; gross: number; totalEdge: number }
export const TIER4_MIN_PAYOUT = 3.5;

function* combos<T>(xs: T[], k: number, start = 0, cur: T[] = []): Generator<T[]> {
  if (cur.length === k) { yield [...cur]; return; }
  for (let i = start; i < xs.length; i++) { cur.push(xs[i]); yield* combos(xs, k, i + 1, cur); cur.pop(); }
}

/** Chon cac ve: nhieu chan nhat truoc, cung so chan thi theo xac suat thang chung giam dan, moi tran chi nam trong 1 ve cua cung mot tang. Dau vao toi da ~20 chan. */
export function buildTickets(pool: PoolLeg[], tier: 3 | 4): Ticket[] {
  const sizes = tier === 3 ? [2, 3] : [4, 5, 6];
  const pl = pool.slice(0, 20);
  const found: Ticket[] = [];
  for (const k of sizes) {
    if (pl.length < k) continue;
    for (const legs of combos(pl, k)) {
      if (!checkParlay(legs, tier).ok) continue;
      const g = grossOdds(legs);
      if (tier === 4 && g < TIER4_MIN_PAYOUT) continue;
      found.push({ tier, legs, gross: g, totalEdge: totalEdge(legs) });
    }
  }
  // Uu tien ve NHIEU chan truoc (du chan thi ghep x nhieu, khong du moi ha xuong x it hon); cung so chan thi
  // chon ve co xac suat thang chung (tich p_cuoi cac chan) cao nhat, hoa thi tong Edge cao hon.
  const joint = (t: Ticket) => t.legs.reduce((p, l) => p * l.pFinal, 1);
  found.sort((a, b) => b.legs.length - a.legs.length || joint(b) - joint(a) || b.totalEdge - a.totalEdge);
  const used = new Set<string>(), out: Ticket[] = [];
  for (const t of found) {
    if (t.legs.some((l) => used.has(l.matchId))) continue;
    t.legs.forEach((l) => used.add(l.matchId));
    out.push(t);
  }
  return out;
}
