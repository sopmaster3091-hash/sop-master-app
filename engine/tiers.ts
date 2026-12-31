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
  demoteRqiBacks?: Side[];           // E-09 RQI thap: ha 1 tang
  /** Dong tien theo tung thi truong; co thi keo cua thi truong nao chi bi loc boi tin hieu thi truong do (thay cho smartMoney). */
  marketMoney?: { x12?: { side: string | null }; ah?: { side: string | null }; ou?: { side: string | null } } | null;
  smartMoney: Side | null;           // huong dich chuyen keo (khong phai tien that, xem GD2)
  stakes: TierStakes;
  excludeCodes?: string[];           // ma keo khong duoc chon lai (phanh tran T-15: tim keo KHAC keo vua huy)
}
export interface TierResult { tier1: TierPick | null; tier2: TierPick | null; codes: string[]; labels: string[]; qualified: Candidate[] }

export const toPick = (tier: 1 | 2, c: Candidate, stake: number, note?: string): TierPick => ({
  tier, market_code: candidateCode(c), market: c.market, selection: c.selection, line: c.line, odds: c.odds, stake,
  p_model: c.pModel, p_market: c.pMarket, p_final: c.pFinal, edge: c.edge, ...(note ? { note } : {}),
});

/** Loi/lo cua keo ban thang theo cach biet ban thang d = nha - khach. +1 thang (ke ca thang nua), -1 thua (ke ca thua nua), 0 hoan tien.
 *  Chap: line theo doi NHA (am = nha chap). Chi 1X2 va Chap (AH); goc/the/Tai-Xiu tra null. */
function goalPayoffSign(c: Candidate, d: number): number | null {
  if (c.market === "1X2") return (c.selection === "HOME" ? d >= 1 : c.selection === "AWAY" ? d <= -1 : d === 0) ? 1 : -1;
  if (c.market === "AH" && c.line !== null) return (c.selection === "HOME" ? 1 : -1) * Math.sign(d + c.line);
  return null;
}
/** Hai keo ban thang KHONG nen o cung 1 bo (Tang 1+2, Top 3) khi:
 *  - TRUNG HET: moi cach biet ban thang deu cho cung ket qua (vd 1X2 Nha va Chap Nha -0.5).
 *  - DOI NGHICH: khong co ty so nao ca hai cung thang (vd 1X2 Nha va Chap Khach +0.5). Chap Khach +1.5 van duoc: nha thang 1 ban thi ca hai cung thang.
 *  Chi so sanh trong nhom 1X2/Chap; keo goc, the, Tai/Xiu tra false. */
export function goalBetsClash(a: Candidate, b: Candidate): boolean {
  let same = true, bothWin = false;
  for (let d = -12; d <= 12; d++) {
    const x = goalPayoffSign(a, d), y = goalPayoffSign(b, d);
    if (x === null || y === null) return false;
    if (x !== y) same = false;
    if (x > 0 && y > 0) bothWin = true;
  }
  return same || !bothWin;
}

/** EV = xac suat x gia - 1 (keo chau A chi la xap xi). Diem = EV / (gia - 1) (ti le Kelly): can ca co hoi thang lan gia. */
export const evOf = (c: Pick<Candidate, "pFinal" | "odds">): number => c.pFinal * c.odds - 1;
export const scoreOf = (c: Pick<Candidate, "pFinal" | "odds">): number => evOf(c) / (c.odds - 1);

export function assignTiers(cands: Candidate[], ctx: TierContext): TierResult {
  const codes: string[] = [], labels: string[] = [];
  if (!ctx.lineupVerified) {
    return { tier1: null, tier2: null, codes: ["E-02"], labels: ["[CANH BAO: CHUA CO DOI HINH - KHONG CO DU DOAN CUOC]"], qualified: [] };
  }
  if (ctx.stakes.halted) return { tier1: null, tier2: null, codes: ["E-12"], labels: ["PHANH VON: DUNG DEN HET NGAY"], qualified: [] };
  if (ctx.stakes.quickReport) { codes.push("E-12"); labels.push("PHANH VON MUC 3: cuoc lai o muc 2, can bao cao nhanh"); }
  if (ctx.xgSource === "goals_based") labels.push("[XG THAY BANG BAN THANG] khong dung Tang 1");

  // Da thi truong (1X2, Chap, Tai/Xiu): moi tang chi xet keo dat CA hai: Edge cua tang va SAN ODDS cua tang (T1 >= 1.85, T2 >= 1.75).
  // Trong cac keo dat, chon keo Edge CAO NHAT (hoa Edge thi lay ty le win cao hon). Khong con ua tien keo cua tren gia thap.
  const banned = new Set(ctx.excludeCodes ?? []);
  const ok = cands
    .filter((c) => !(c.backs && ctx.excludeBacks.includes(c.backs)) && !banned.has(candidateCode(c)))
    .filter((c) => evOf(c) > 0)
    .sort((a, b) => scoreOf(b) - scoreOf(a) || b.pFinal - a.pFinal);
  // Dong tien loc CA Tang 1 va Tang 2; keo bi phan bac thi lui sang ung vien ke tiep.
  const moneyOk = (c: Candidate) => {
    if (!ctx.marketMoney) return !ctx.smartMoney || !c.backs || c.backs === ctx.smartMoney;
    const side = c.market === "1X2" ? ctx.marketMoney.x12?.side : c.market === "AH" ? ctx.marketMoney.ah?.side : c.market === "OU" ? ctx.marketMoney.ou?.side : null;
    return !side || side === String(c.selection).toLowerCase();
  };
  const t1Allowed = ctx.xgSource !== "goals_based";
  let t1 = t1Allowed ? ok.find((c) => c.edge >= THRESHOLDS.tier1Edge && c.odds >= THRESHOLDS.tier1MinOdds && moneyOk(c)) ?? null : null;
  // Tang 2: Edge >= 2% va odds >= 1.75, khac thi truong voi Tang 1, va dong tien khong phan bac phia duoc chon.
  // Tang 2 khong duoc trung hoac doi nghich voi Tang 1 trong nhom keo ban thang (1X2 + Chap): xem goalBetsClash. Keo bi chan thi find() lui sang ung vien ke tiep
  // (Chap goc, Tai/Xiu goc, Tai/Xiu the, ...). Khong con ai dat nguong thi Tang 2 de trong.
  const t2ok = (c: Candidate) => c.edge >= THRESHOLDS.tier2Edge && c.odds >= THRESHOLDS.tier2MinOdds && (!t1 || (c.market !== t1.market && !goalBetsClash(c, t1)))
    && moneyOk(c);
  // Tang 2 = keo Edge CAO NHAT con lai dat nguong Tang 2 (khong mau thuan Tang 1). Keo du Tang 1 thu 2, thu 3 cung di theo thu tu Edge nen 2 keo cao nhat la Tang 1, Tang 2.
  let t2 = ok.find(t2ok) ?? null;

  let demoted = false;
  const byLfi = !!t1?.backs && ctx.demoteBacks.includes(t1.backs), byRqi = !!t1?.backs && !!ctx.demoteRqiBacks?.includes(t1.backs);
  const why = byLfi ? "E-07" : "E-09";
  if (byLfi || byRqi) {   // ha 1 tang von
    demoted = true; codes.push(why); labels.push(`${why}: ${byLfi ? "LFI cao" : "RQI thap"}, ha Tang 1 xuong Tang 2`);
    t2 = t1; t1 = null;
  }
  const tier1 = t1 ? toPick(1, t1, ctx.stakes.t1) : null;
  const tier2 = t2 ? toPick(2, t2, ctx.stakes.t2, demoted ? `ha tu Tang 1 (${why})` : undefined) : null;
  // Moi keo du chuan (Edge + gia + dong tien + EV > 0), ke ca keo khong duoc vao tang: luu lai de kiem toan lam hoc lieu.
  const qualified = ok.filter((c) => moneyOk(c) && ((c.edge >= THRESHOLDS.tier2Edge && c.odds >= THRESHOLDS.tier2MinOdds) || (c.edge >= THRESHOLDS.tier1Edge && c.odds >= THRESHOLDS.tier1MinOdds)));
  return { tier1, tier2, codes, labels, qualified };
}
