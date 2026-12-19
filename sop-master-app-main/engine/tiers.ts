// Chon Tang 1 va Tang 2 tu danh sach ung vien. Quyet dinh: 15.3C (Edge 3% / 2%), 15.3 muc E (xG thay bang ban thang thi khong dung Tang 1),
// 14.3 muc 16 (khong co keo dat nguong cua tang do thi huy keo cua tang do), R2/R5 (loai keo ung ho ben bi gay truc doc / bay odds).
import { THRESHOLDS } from "./devig.ts";
import type { TierStakes } from "./bankroll.ts";
import { candidateCode } from "./market.ts";
import type { Candidate, Side } from "./market.ts";

export interface TierPick {
  tier: 1 | 2; market_code: string; market: string; selection: string; line: number | null;
  odds: number; stake: number; p_model: number; p_market: number; p_final: number; edge: number; note?: string;
}
export interface TierContext {
  lineupVerified: boolean;
  xgSource: string | null;           // 'goals_based' thi khong dung Tang 1
  excludeBacks: Side[];              // E-03 gay truc doc, E-04 bay odds
  demoteBacks: Side[];               // E-07 LFI cao: ha 1 tang
  smartMoney: Side | null;           // huong dich chuyen keo (khong phai tien that, xem GD2)
  stakes: TierStakes;
  excludeCodes?: string[];           // ma keo khong duoc chon lai (phanh tran T-15: tim keo KHAC keo vua huy)
}
export interface TierResult { tier1: TierPick | null; tier2: TierPick | null; codes: string[]; labels: string[] }

export const toPick = (tier: 1 | 2, c: Candidate, stake: number, note?: string): TierPick => ({
  tier, market_code: candidateCode(c), market: c.market, selection: c.selection, line: c.line, odds: c.odds, stake,
  p_model: c.pModel, p_market: c.pMarket, p_final: c.pFinal, edge: c.edge, ...(note ? { note } : {}),
});

export function assignTiers(cands: Candidate[], ctx: TierContext): TierResult {
  const codes: string[] = [], labels: string[] = [];
  if (!ctx.lineupVerified) {
    return { tier1: null, tier2: null, codes: ["E-02"], labels: ["[CANH BAO: CHUA CO DOI HINH - KHONG CO DU DOAN CUOC]"] };
  }
  if (ctx.stakes.halted) return { tier1: null, tier2: null, codes: ["E-12"], labels: ["PHANH VON: DUNG DEN HET NGAY"] };
  if (ctx.stakes.quickReport) { codes.push("E-12"); labels.push("PHANH VON MUC 3: cuoc lai o muc 2, can bao cao nhanh"); }
  if (ctx.xgSource === "goals_based") labels.push("[XG THAY BANG BAN THANG] khong dung Tang 1");

  // Da thi truong (1X2, Chap, Tai/Xiu): moi tang chi xet keo dat CA hai: Edge cua tang va SAN ODDS cua tang (T1 >= 1.85, T2 >= 1.75).
  // Trong cac keo dat, chon keo Edge CAO NHAT (hoa Edge thi lay ty le win cao hon). Khong con ua tien keo cua tren gia thap.
  const banned = new Set(ctx.excludeCodes ?? []);
  const ok = cands
    .filter((c) => !(c.backs && ctx.excludeBacks.includes(c.backs)) && !banned.has(candidateCode(c)))
    .sort((a, b) => b.edge - a.edge || b.pFinal - a.pFinal);
  const t1Allowed = ctx.xgSource !== "goals_based";
  let t1 = t1Allowed ? ok.find((c) => c.edge >= THRESHOLDS.tier1Edge && c.odds >= THRESHOLDS.tier1MinOdds) ?? null : null;
  // Tang 2: Edge >= 2% va odds >= 1.75, khac thi truong voi Tang 1, va Smart Money (dich chuyen keo) khong phan bac phia duoc chon.
  const t2ok = (c: Candidate) => c.edge >= THRESHOLDS.tier2Edge && c.odds >= THRESHOLDS.tier2MinOdds && (!t1 || c.market !== t1.market)
    && (!ctx.smartMoney || !c.backs || c.backs === ctx.smartMoney);
  let t2 = ok.find(t2ok) ?? null;

  let demoted = false;
  if (t1 && t1.backs && ctx.demoteBacks.includes(t1.backs)) {   // E-07: ha 1 tang von
    demoted = true; codes.push("E-07"); labels.push("E-07: LFI cao, ha Tang 1 xuong Tang 2");
    t2 = t1; t1 = null;
  }
  const tier1 = t1 ? toPick(1, t1, ctx.stakes.t1) : null;
  const tier2 = t2 ? toPick(2, t2, ctx.stakes.t2, demoted ? "ha tu Tang 1 (E-07)" : undefined) : null;
  return { tier1, tier2, codes, labels };
}
