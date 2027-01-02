import type { AbsenceCoefs } from "../../engine/rqi.ts";
// GD3 Lock-in, 3 mốc: G3A (T-60, cửa sổ 60..35 phút): xác minh đội hình, tính Edge, ra Tầng 1/2 tạm.
// G3B (T-30, cửa sổ 30..10 phút): chốt FINAL_LOCKED. G3C (T-15, cửa sổ 15..5 phút): Circuit Breaker lớp 1, quét lại đội hình lúc khởi động;
// nếu một trụ cột GK/CB/CM/ST của đội hình đã chốt bị thay ra thì hủy Tầng 1, hủy kèo ủng hộ đội gãy trục, dồn sang kèo an toàn khác.
// Tầng 3/4 (xiên) chốt ngay khi mọi chân có đội hình, trước giờ đá chân đầu 5 phút.
// Nguyên tắc: thiếu dữ liệu thì ghi thiếu, không điền thay (D1). Dòng đã FINAL_LOCKED không bị ghi đè (bất biến).
import { STAGE_OFFSETS_MIN } from "../scheduler.ts";
import { ClubMatcher } from "../clubMatch.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureDetail, FixtureProvider, OddsProvider } from "../providers/types.ts";
import { E17_LOCK } from "../repo.ts";
import type { BaselineRow, ClubMeta, LockinRow, MinuteRow, UnavailableRow, ParlayLegRow, ParlayTicketRow, Repo, TrackingRow } from "../repo.ts";
import {
  assignTiers, brakeLevel, goalBetsClash, buildTickets, candidateCode, capByDailyBankroll, coachChangeActive, D6_SHRINK, dateUtc, DEFAULT_MODEL_WEIGHT,
  DAILY_BANKROLL, e07XgMultiplier, lfiLevel, modelCandidates, PARLAY, rule_checkCoreAxis, rule_checkLfi, rule_checkRqi, tierStakes, weeklyBrake,
  availableBankroll, pickScore, defensivePenalty, absenceImpact, spAdjust, SP_EDGE_G3_TRIGGER, spEdge, styleMatchup, styleTags, THRESHOLDS, wpf,
} from "../../engine/index.ts";
import { evOf, scoreOf } from "../../engine/tiers.ts";
import type { AbsentPosition, Candidate, PoolLeg, Side, TierPick, TierStakes } from "../../engine/index.ts";
import { applyMotivation, computeMotivation, NO_MOTIVATION } from "./motivationTrigger.ts";
import type { MotivationReport } from "./motivationTrigger.ts";
import type { LeagueCode } from "../providers/types.ts";
import { readG3Inputs } from "./g3inputs.ts";
import { parseCandidateCode } from "./settlement.ts";
import { MISSING } from "./baseline.ts";
import { buildConsensus, marketInput, TRAP_LABEL } from "./oddsAnalysis.ts";
import type { Consensus } from "./oddsAnalysis.ts";
import { analyzeSquad, withRoles } from "./squad.ts";
import { fatigueXgFactor } from "../../engine/lfi.ts";
import type { LineupPlayer, SquadResult } from "./squad.ts";
import { lambdasOf } from "./tracking.ts";
import { ApiBudget } from "./apiBudget.ts";
import { clubIdsFromMatchId, FixtureLocator, OutOfBudget } from "./fixtureLocator.ts";
import { flushUsage } from "./providers.ts";
import { CARD_HCP_EDGE_MIN, cardHcpEdge, cardMu, extraCandidatesFor, extraForLockin, isDerby, tensionOf } from "./sideMarkets.ts";
import type { ExtraInputs } from "./sideMarkets.ts";

export type G3Stage = "G3A" | "G3B" | "G3C";
// GĐ3: 3 mốc T-1h (G3A), T-30p (G3B), T-15p (G3C, phanh trận). Cửa sổ sau mỗi mốc để cron còn thử lại.
export const G3_WINDOW = { horizonAfter: 240 } as const;
// Cua so rong de KHONG LO khi lich chay thuc te thua (log 18/12/2026: cron GitHub chay cach nhau 31-51 phut thay vi 15).
// G3A: 60 -> 30 phut truoc gio da; G3B: 30 phut -> luc bong lan; G3C: 15 phut -> luc bong lan. Van chi quet TRUOC gio da (minutesToKickoff > 0).
const G3_SLACK_MIN: Record<G3Stage, number> = { G3A: 30, G3B: 30, G3C: 15 };
export const RETRY_G3_MIN = 10;
// Cửa sổ G3C chỉ 10 phút nên thử lại sau 4 phút (nhỏ hơn chu kỳ 5 phút của Worker).
export const retryG3Min = (st: G3Stage): number => (st === "G3C" ? 4 : RETRY_G3_MIN);
export const G3_SNAPSHOT: Record<G3Stage, "T1H" | "T30M" | "CLOSING"> = { G3A: "T1H", G3B: "T30M", G3C: "CLOSING" };

/** Mọi mốc đang trong cửa sổ (G3B và G3C chồng nhau trong 15..10 phút), theo thứ tự ưu tiên. */
export function stagesG3(minutesToKickoff: number): G3Stage[] {
  const hit = (["G3A", "G3B", "G3C"] as const).filter((st) => {
    const off = STAGE_OFFSETS_MIN[st];
    return minutesToKickoff <= off && minutesToKickoff > off - G3_SLACK_MIN[st];
  });
  // Con <= 10 phut: uu tien G3C (chot muon, anh chup kèo CLOSING) truoc G3B.
  return minutesToKickoff <= 10 && hit.includes("G3C") ? ["G3C", ...hit.filter((x) => x !== "G3C")] : hit;
}
export const pickStageG3 = (minutesToKickoff: number): G3Stage | null => stagesG3(minutesToKickoff)[0] ?? null;

export interface LockinDeps { repo: Repo; odds: OddsProvider & FixtureProvider; now: Date; season: string; dailyLimit?: number; reserve?: number;
  /** Goc/the (tuy chon): gia goc da luu + ky vong goc. Loi hoac khong truyen -> bo qua, GD3 chay nhu cu. */
  extra?: (b: BaselineRow, cl: { home: string; away: string }) => Promise<ExtraInputs | null> }
export interface LockinReport {
  e17Locked: boolean; considered: number; written: number; locked: number; ticketsCreated: number; breakers: number;
  skipped: { match: string; reason: string }[]; stoppedEarly: string | null;
  /** Chan doan tung tran (moc, con may phut, nguon doi hinh tra ve gi) de doc log GitHub Actions. */
  notes?: string[];
}

// ------------------------------------------------------------------ đánh giá một trận (hàm thuần)
export interface EvalInput {
  coefs?: AbsenceCoefs;                                  // he so vang nguoi (mac dinh neu thieu)
  b: BaselineRow; lineups: FixtureDetail["lineups"]; consensus: Consensus | null; tracking: TrackingRow | null;
  homeClub: string; awayClub: string; log: MinuteRow[]; injuries?: UnavailableRow[]; extraLog?: MinuteRow[]; departed?: { club_id: string; player_name: string; effective_date: string }[]; kickoff: Date; stakes: TierStakes; d6: { home: boolean; away: boolean };
  styles?: { home: string | null; away: string | null };   // clubs.style_note, cho công thức 8 (TSS)
  scores?: { score: string; odds: number }[];              // bang gia ty so chinh xac (Tang 4)
  motivation?: MotivationReport;                             // công thức 6, cùng hàm tính với GĐ2
  extra?: ExtraInputs | null;                                // góc/thẻ: chỉ nhãn E-08, gợi ý Tài góc, payload (chưa vào Tầng)
}
export interface EvalOutput {
  verified: boolean; fields: Record<string, unknown>; codes: string[]; labels: string[];
  leg: { marketCode: string; odds: number; pFinal: number; edge: number } | null; pickStake: number;
}

const axisText = (sq: SquadResult): string =>
  sq.coreAbsent === null ? "[THIEU DU LIEU]" : (["gk", "cb", "cm", "st"] as const).map((k) => `${k.toUpperCase()} ${sq.coreAbsent![k] ? "VANG" : "ok"}`).join(", ");
const strip = (p: LineupPlayer) => ({ id: p.id, name: p.name, pos: p.pos, grid: p.grid, number: p.number ?? null, role: p.role });


/** Luot ve cup: cach biet luot di tu 2 ban thi gan nhan (chi de xem xet, khong doi xG). */
export function firstLegLabel(rows: { home_club_id: string | null; away_club_id: string | null; goals_home: number | null; goals_away: number | null; kickoff_utc: string }[], home: string, away: string, kickoff: Date): string | null {
  const f = rows.find((r) => r.home_club_id === away && r.away_club_id === home && r.goals_home !== null && r.goals_away !== null
    && kickoff.getTime() > new Date(r.kickoff_utc).getTime() && kickoff.getTime() - new Date(r.kickoff_utc).getTime() < 30 * 86400000 && new Date(r.kickoff_utc).getUTCMonth() <= 4);
  if (!f) return null;
  const diff = f.goals_away! - f.goals_home!;
  return Math.abs(diff) >= 2 ? `[LUOT VE] doi ${diff < 0 ? "nha" : "khach"} thua luot di ${Math.abs(diff)} ban` : null;
}

export function evaluateMatch(i: EvalInput): EvalOutput {
  const codes: string[] = [], labels: string[] = [];
  const lam = lambdasOf(i.b);
  const verified = !!i.lineups && i.lineups.home.starters.length === 11 && i.lineups.away.starters.length === 11;
  const base = {
    match_order: i.b.match_order ?? null, kickoff_time_gmt7: i.b.kickoff_time_gmt7, league_name: i.b.league_name, match_title: i.b.match_title, match_id: i.b.match_id,
    official_lineup_check: verified,
  };
  if (!verified) {
    return {
      verified, codes: ["E-02"], labels: ["[CANH BAO: CHUA CO DOI HINH - KHONG CO DU DOAN CUOC]"], leg: null, pickStake: 0,
      fields: { ...base, core_axis_sanity: MISSING, lineup_depth_rqi: null, risk_level_label: "NO_SIGNAL", top3_predictions_summary: null,
        lockin_payload: { codes: ["E-02"], note: "chua co doi hinh chinh thuc" } },
    };
  }
  const L = i.lineups!;
  const hs = withRoles(L.home.starters), as = withRoles(L.away.starters);
  const kickoff = i.kickoff;
  const sqH = analyzeSquad({ clubId: i.homeClub, starters: hs, subs: L.home.subs, log: i.log, extra: i.extraLog, departed: i.departed, injuries: i.injuries, kickoff });
  // Cup chau Au: chu nha khong di chuyen, doi khach bay sang nuoc khac.
  const sqA = analyzeSquad({ clubId: i.awayClub, starters: as, subs: L.away.subs, log: i.log, extra: i.extraLog, departed: i.departed, injuries: i.injuries, kickoff, europeAwayToday: /^C[123]$/.test(i.b.league_code) });

  const excludeBacks: Side[] = [], demoteBacks: Side[] = [], demoteRqiBacks: Side[] = [];
  const axis = (sq: SquadResult) => (sq.coreAbsent ? rule_checkCoreAxis(sq.coreAbsent) : null);
  const axH = axis(sqH), axA = axis(sqA);
  if (axH) { excludeBacks.push("home"); codes.push("E-03"); labels.push(`${axH.label} (nha)`); }
  if (axA) { excludeBacks.push("away"); if (!codes.includes("E-03")) codes.push("E-03"); labels.push(`${axA.label} (khach)`); }

  let lh = lam?.h ?? null, la = lam?.a ?? null;
  const e07 = (sq: SquadResult) => (sq.lfi !== null ? rule_checkLfi(sq.lfi) : null);
  const lfiH = e07(sqH), lfiA = e07(sqA);
  const inp = readG3Inputs(i.b);
  const missing: string[] = [];

  // Công thức 9 (WPF), công thức 8 phần phong cách (TSS), công thức 5 (SP_Edge), công thức 4 (lỗi phòng ngự): tính một lần, áp xuống dưới nếu có xG nền.
  const wpfV = inp.weather ? wpf(inp.weather) : null;
  if (wpfV === null) missing.push("WPF: thieu weather_pitch_condition");
  const tH = styleTags(i.styles?.home), tA = styleTags(i.styles?.away);
  const style = tH && tA ? styleMatchup(tH, tA) : null;
  if (!style) missing.push("TSS phong cach: thieu style_note CLB");
  const spV = inp.setPiece ? spEdge(inp.setPiece.home, inp.setPiece.away) : null;
  if (spV === null) missing.push("SP_Edge: thieu setpiece_xg_xga_stat");
  const penOf = (errors: number | null | undefined, fouls: number | null, side: string): number | null => {
    if ((errors === null || errors === undefined) && fouls === null) return null;
    if (errors === null || errors === undefined) missing.push(`Loi phong ngu (${side}): thieu defensive_errors_stat, chi tinh phan loi pham`);
    if (fouls === null) missing.push(`Loi pham then chot (${side}): nhat ky chua du so lieu`);
    return Math.min(0.3, defensivePenalty(errors ?? 0, fouls ?? 0));
  };
  const penH = penOf(inp.defErrors?.home ?? sqH.defErrors, sqH.keyFoulsAvg, "nha"), penA = penOf(inp.defErrors?.away ?? sqA.defErrors, sqA.keyFoulsAvg, "khach");
  if (penH === null && penA === null) missing.push("Cong thuc 4: thieu loi phong ngu va loi pham then chot");

  const mot = i.motivation ?? NO_MOTIVATION;
  if (mot.status === "THIEU_DU_LIEU") missing.push(`Cong thuc 6: ${mot.note}`);

  if (lh !== null && la !== null) {
    ({ h: lh, a: la } = applyMotivation({ h: lh, a: la }, mot));
    if (mot.status === "OK" && ((mot.home?.factor ?? 1) > 1 || (mot.away?.factor ?? 1) > 1)) labels.push(`CT6 dong luc: nha x${mot.home?.factor ?? 1}, khach x${mot.away?.factor ?? 1}`);
    const absH = absenceImpact(sqH.absent ?? [], i.coefs), absA = absenceImpact(sqA.absent ?? [], i.coefs);
    lh *= absH.att * absA.def;
    la *= absA.att * absH.def;
    if (sqH.fatigue != null && sqA.fatigue != null) {
      const fh = fatigueXgFactor(sqH.fatigue, sqA.fatigue), fa = fatigueXgFactor(sqA.fatigue, sqH.fatigue);
      lh *= fh; la *= fa;
      if (Math.abs(fh - 1) >= 0.02) labels.push(`Met moi tuong doi: xG nha x${fh.toFixed(2)}, khach x${fa.toFixed(2)}`);
    }
    if (lfiH) { lh *= e07XgMultiplier(0.5); demoteBacks.push("home"); }
    if (lfiA) { la *= e07XgMultiplier(0.5); demoteBacks.push("away"); }
    if (wpfV !== null && wpfV < 1) { lh *= wpfV; la *= wpfV; labels.push(`WPF ${wpfV.toFixed(2)}: thoi tiet/san bai giam xG`); }
    if (style && style.matchup !== "neutral") { lh *= style.home; la *= style.away; labels.push(`TSS ${style.home.toFixed(2)}/${style.away.toFixed(2)}: ${style.label}`); }
    const e09H = sqH.rqi !== null ? rule_checkRqi(sqH.rqi) : null, e09A = sqA.rqi !== null ? rule_checkRqi(sqA.rqi) : null;
    if (e09H) { lh = Math.max(0.05, lh - 0.125); la += 0.125; codes.push("E-09"); labels.push(`${e09H.label} (nha)`); demoteRqiBacks.push("home"); }
    if (e09A) { la = Math.max(0.05, la - 0.125); lh += 0.125; if (!codes.includes("E-09")) codes.push("E-09"); labels.push(`${e09A.label} (khach)`); demoteRqiBacks.push("away"); }
    if (spV !== null && !(i.b.baseline_payload as { spEdge?: unknown } | null | undefined)?.spEdge) { const adj = spAdjust(spV); lh = Math.max(0.05, lh + adj.home); la = Math.max(0.05, la + adj.away); }
    if (penH !== null) { la += penH; if (penH > 0) labels.push(`Loi phong ngu nha +${penH.toFixed(2)} xG cho khach`); }
    if (penA !== null) { lh += penA; if (penA > 0) labels.push(`Loi phong ngu khach +${penA.toFixed(2)} xG cho nha`); }
  }
  for (const [sq, side] of [[sqH, "nha"], [sqA, "khach"]] as const)
    if (sq.lfi !== null && lfiLevel(sq.lfi) === "warn") labels.push(`[CANH BAO MET MOI] LFI ${sq.lfi.toFixed(2)} (${side})`);
  for (const [sq, side] of [[sqH, "nha"], [sqA, "khach"]] as const)
    if (sq.lfi !== null && sq.travelled) labels.push(`Di chuyen cup chau Au (${side}): LFI ${sq.lfi.toFixed(2)}`);
  if (lfiH) { codes.push("E-07"); labels.push("LFI cao (nha)"); }
  if (lfiA) { if (!codes.includes("E-07")) codes.push("E-07"); labels.push("LFI cao (khach)"); }

  // Công thức 5 sát giờ G: SP_Edge >= +0.30 xG (bên có lợi) và đối phương vắng trung vệ thòng => ĐÁNH DẤU XEM XÉT Tài bàn thắng / Tài phạt góc.
  // Không tự mở lệnh: kèo vẫn do bước chọn đa thị trường quyết định (tỷ lệ win cao nhất trong các kèo đạt ngưỡng Edge của tầng).
  const spFav: Side | null = spV === null ? null : spV >= SP_EDGE_G3_TRIGGER ? "home" : spV <= -SP_EDGE_G3_TRIGGER ? "away" : null;
  const spReview = spFav !== null && !!(spFav === "home" ? sqA : sqH).coreAbsent?.cb;

  const tp = (i.tracking?.tracking_payload ?? {}) as { trap_upper?: Side | null; towards?: Side | null; market_signals?: import("./marketFlow.ts").MarketSignals | null };
  if (i.tracking?.trap_odds_warning === TRAP_LABEL && tp.trap_upper) {
    excludeBacks.push(tp.trap_upper); codes.push("E-04"); labels.push(`${TRAP_LABEL} (cua tren: ${tp.trap_upper === "home" ? "nha" : "khach"})`);
  }
  const d6 = i.d6.home || i.d6.away;
  if (d6) { codes.push("E-10"); labels.push("D6: doi HLV trong 3 tran, bien an toan 10%"); }

  const cands: Candidate[] = lh !== null && la !== null && i.consensus
    ? modelCandidates(lh, la, marketInput(i.consensus), DEFAULT_MODEL_WEIGHT, d6 ? D6_SHRINK : 0) : [];
  if (cands.length === 0) { labels.push(MISSING + " (keo hoac xG nen)"); }

  // The: tinh lai theo loi choi (style_note) va Tension (CT6 / derby).
  const tension = tensionOf(Math.max(mot.home?.factor ?? 1, mot.away?.factor ?? 1), isDerby(String(i.b.home_team ?? ""), String(i.b.away_team ?? "")));
  const extra = i.extra?.cardBase ? { ...i.extra, cards: cardMu(i.extra.cardBase.payload, i.extra.cardBase.leagueFouls, { home: tH, away: tA }, tension) } : i.extra;
  const hcp = extra?.lines.find((l) => l.kind === "CARD" && l.market === "AH");
  const hcpEdge = hcp && extra?.cards ? cardHcpEdge(extra.cards, hcp.line) : null;
  if (hcpEdge !== null && Math.abs(hcpEdge) >= CARD_HCP_EDGE_MIN) labels.push(`[CANH BAO KEO THE VALUE] chap the lech ${hcpEdge.toFixed(2)}: nghieng ${hcpEdge > 0 ? "nha" : "khach"}`);
  // Goc va the: gop vao danh sach ung vien Tang 1/2 (cung nguong Edge va san odds).
  if (cands.length) cands.push(...(extraCandidatesFor(extra) as unknown as Candidate[]));
  const tiers = assignTiers(cands, { lineupVerified: true, xgSource: (i.b.xg_source as string | null) ?? null, excludeBacks, demoteBacks, demoteRqiBacks, smartMoney: tp.towards ?? null, marketMoney: tp.market_signals ?? null, stakes: i.stakes });
  codes.push(...tiers.codes.filter((c) => !codes.includes(c))); labels.push(...tiers.labels);
  const overCand = cands.filter((c) => c.market === "OU" && c.selection === "OVER")[0] ?? null;
  const ccriNum = i.b.composite_card_risk_index === null || i.b.composite_card_risk_index === undefined ? null : Number(i.b.composite_card_risk_index);
  const ex = extraForLockin({ ccri: Number.isFinite(ccriNum) ? ccriNum : null, spReview: !!(spReview && spFav), extra });
  const spReviewInfo = spReview && spFav ? {
    side: spFav, sp_edge: spV,
    over_goals: overCand ? { market_code: candidateCode(overCand), p_final: overCand.pFinal, edge: overCand.edge, meets_tier2_edge: overCand.edge >= THRESHOLDS.tier2Edge } : null,
    corners: ex.spCorner ?? MISSING + " (chua co keo phat goc)",
  } : null;
  if (spReviewInfo) labels.push(`[SP_EDGE XEM XET] ${spV!.toFixed(2)} xG nghieng ${spFav === "home" ? "nha" : "khach"}, doi phuong vang CB: xem xet Tai ban thang / Tai phat goc (khong tu mo lenh)`);
  codes.push(...ex.codes.filter((c) => !codes.includes(c))); labels.push(...ex.labels);
  if (missing.length) { codes.push("E-13"); labels.push(`[THIEU DU LIEU - CAN BO SUNG THU CONG] ${missing.join("; ")}`); }

  const allowed = cands.filter((c) => !(c.backs && excludeBacks.includes(c.backs)));
  const legCand = i.stakes.t3 > 0 || i.stakes.t4 > 0
    // Chan xien = keo tot nhat cua tran (Diem nhu Tang 1-2), khong uu tien loai keo; gia tu 1.31.
    ? allowed.filter((c) => c.pFinal >= PARLAY.legMinProb && c.edge >= PARLAY.legMinEdge && c.odds >= PARLAY.legMinOdds && evOf(c) > 0).sort((a, b) => scoreOf(b) - scoreOf(a) || b.pFinal - a.pFinal)[0] ?? null : null;
  // Tang 4 ty so: chi khi co xG that (khong chi suy tu ban thang) va phanh von con mo Tang 4. Khong tinh vao pickStake / ROI Tang 1+2.
  const scorePick = lh !== null && la !== null && i.b.xg_source !== "goals_based" ? pickScore(lh, la, i.scores ?? [], i.stakes.t4) : null;
  const pickStake = (tiers.tier1?.stake ?? 0) + (tiers.tier2?.stake ?? 0);
  const rqiMin = [sqH.rqi, sqA.rqi].filter((x): x is number => x !== null);
  const coreText = (sq: SquadResult, ax: typeof axH) => (sq.coreAbsent === null ? "[THIEU DU LIEU]" : ax ? "[CANH BAO GAY TRUC DOC]" : "OK");
  const noPick = !tiers.tier1 && !tiers.tier2;
  const risk = noPick ? "NO_SIGNAL" : codes.filter((c) => c !== "E-12" && c !== "E-13").length === 0 ? "LOW" : codes.filter((c) => c !== "E-13").length === 1 ? "MEDIUM" : "HIGH";

  // Top 3: moi thi truong (1X2, Chap, Tai/Xiu) CHI MOT keo (phia co Edge cao nhat), Edge > 0, bo phia bi loai (E-03/E-04).
  // Ngoai ra bo keo ban thang TRUNG hoac DOI NGHICH voi keo da chon (vd 1X2 Khach va Chap Khach -0.5 la 1; xem goalBetsClash).
  const top3Pick: Candidate[] = [];
  for (const c of allowed.filter((x) => x.edge > 0).sort((a, b) => b.edge - a.edge || b.pFinal - a.pFinal)) {
    if (top3Pick.length >= 3) break;
    if (top3Pick.some((p) => p.market === c.market || goalBetsClash(p, c))) continue;
    top3Pick.push(c);
  }
  const top3 = top3Pick.map((c) => ({ market_code: candidateCode(c), odds: c.odds, p_final: c.pFinal, p_market: c.pMarket, p_model: c.pModel, edge: c.edge }));

  return {
    verified, codes, labels, leg: legCand ? { marketCode: candidateCode(legCand), odds: legCand.odds, pFinal: legCand.pFinal, edge: legCand.edge } : null, pickStake,
    fields: {
      ...base,
      core_axis_sanity: `nha: ${coreText(sqH, axH)} | khach: ${coreText(sqA, axA)}`,
      lineup_depth_rqi: rqiMin.length ? Math.min(...rqiMin) : null,
      home_lineup_starters: hs.map(strip), home_lineup_subs: L.home.subs, away_lineup_starters: as.map(strip), away_lineup_subs: L.away.subs,
      tactical_synergy_note: `So do: ${L.home.formation ?? "?"} vs ${L.away.formation ?? "?"}. Doi dau phong cach: ${style ? `${style.label} (he so ${style.home.toFixed(2)}/${style.away.toFixed(2)})` : MISSING}. Truc doc nha: ${axisText(sqH)} | khach: ${axisText(sqA)}`,
      tier1_market_code: tiers.tier1?.market_code ?? null, tier1_line_odds_stakes: tiers.tier1 ?? null,
      tier2_market_code: tiers.tier2?.market_code ?? null, tier2_line_odds_stakes: tiers.tier2 ?? null,
      top3_predictions_summary: top3.length ? top3 : null,
      tier4_score_code_odds_stakes: scorePick,
      risk_level_label: risk,
      lfi_home_score: sqH.lfi, lfi_away_score: sqA.lfi,
      lockin_payload: {
        formation: { home: L.home.formation ?? null, away: L.away.formation ?? null },
        codes, labels, lambda_before: lam, lambda_after: lh !== null && la !== null ? { h: lh, a: la } : null, rqi: { home: sqH.rqi, away: sqA.rqi },
        absent_usual: { home: sqH.absentNames, away: sqA.absentNames }, squad_notes: { home: sqH.notes, away: sqA.notes },
        model_source: i.b.xg_source ?? null, parlay_leg: legCand ? { marketCode: candidateCode(legCand), odds: legCand.odds, pFinal: legCand.pFinal, edge: legCand.edge } : null,
        motivation: mot, wpf: wpfV, tss: style ? { matchup: style.matchup, home: style.home, away: style.away } : null, sp_edge: spV, sp_review: spReviewInfo, extra_markets: ex.payload,
        defensive_penalty: { home: penH, away: penA }, key_fouls_avg: { home: sqH.keyFoulsAvg, away: sqA.keyFoulsAvg },
        inputs_missing: missing, unavailable: ["CCRI the", "Travel_Penalty LFI: moi tinh di chuyen cup chau Au san khach (chua tinh quang duong, mui gio, doi tuyen)"],
        cands: cands.map((c) => ({ ...c })),
        qualified: tiers.qualified.map((c) => ({ code: candidateCode(c), market: c.market, selection: c.selection, line: c.line, odds: c.odds, pModel: c.pModel, pMarket: c.pMarket, pFinal: c.pFinal, edge: c.edge })),
        // Đầu vào để phanh trận T-15p tính lại kèo mà không phải gọi lại nguồn kèo
        consensus: i.consensus ?? null, exclude_backs: excludeBacks, demote_backs: demoteBacks, demote_rqi_backs: demoteRqiBacks, smart_money: tp.towards ?? null, market_money: tp.market_signals ?? null, d6,
      },
    },
  };
}

// ------------------------------------------------------------------ Circuit Breaker lớp 1 (T-15p)
const CORE_ROLES = ["GK", "CB", "CM", "ST"];
const nameKey = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const backsOfCode = (code: string): Side | null => {
  const c = parseCandidateCode(code);
  return c && (c.market === "1X2" || c.market === "AH") ? (c.selection === "HOME" ? "home" : c.selection === "AWAY" ? "away" : null) : null;
};
const backsOfPick = (p: { market?: string; selection?: string } | null): Side | null =>
  p && (p.market === "1X2" || p.market === "AH") ? (p.selection === "HOME" ? "home" : p.selection === "AWAY" ? "away" : null) : null;

export interface BreakerInput { lock: LockinRow; lineups: FixtureDetail["lineups"]; stakes: TierStakes; consensus?: Consensus | null; coefs?: AbsenceCoefs }
export interface BreakerOutcome {
  checked: boolean;                       // false = chưa có đội hình T-15, thử lại ở lượt sau
  broken: Side[]; removed: { side: Side; name: string; role: string }[];
  cancelled: string[]; replaced: TierPick[]; row: Record<string, unknown> | null;
}

/**
 * Quét đội hình lúc khởi động so với đội hình đã chốt. Trụ cột GK/CB/CM/ST bị thay ra = gãy trục dọc (R6).
 * Khi gãy: hủy từng lệnh đơn Tầng 1 và Tầng 2 đang có, rồi tìm kèo KHÁC đủ ngưỡng của chính tầng đó (Tầng 1: Edge ≥ 3%, Tầng 2: ≥ 2%),
 * chọn kèo tỷ lệ win cao nhất trong đa thị trường, tính lại xG theo trụ cột vừa mất, loại kèo ủng hộ đội gãy trục. Không có thì hủy lệnh tầng đó.
 * Hàm thuần.
 */
export function evaluateBreaker(i: BreakerInput): BreakerOutcome {
  const none: BreakerOutcome = { checked: false, broken: [], removed: [], cancelled: [], replaced: [], row: null };
  const L = i.lineups;
  if (!L || L.home.starters.length !== 11 || L.away.starters.length !== 11) return none;
  const stored = { home: (i.lock.home_lineup_starters ?? []) as { id: string; name: string; role: string | null }[], away: (i.lock.away_lineup_starters ?? []) as { id: string; name: string; role: string | null }[] };
  const removed: BreakerOutcome["removed"] = [];
  for (const side of ["home", "away"] as const) {
    const now = L[side].starters;
    for (const p of stored[side]) {
      const still = now.some((n) => n.id === p.id || nameKey(n.name) === nameKey(p.name));
      if (!still && p.role && CORE_ROLES.includes(p.role)) removed.push({ side, name: p.name, role: p.role });
    }
  }
  const broken = [...new Set(removed.map((r) => r.side))];
  const payload = (i.lock.lockin_payload ?? {}) as Record<string, unknown>;
  const base: BreakerOutcome = { checked: true, broken, removed, cancelled: [], replaced: [], row: null };
  if (broken.length === 0) {
    base.row = { match_id: i.lock.match_id, lockin_payload: { ...payload, circuit_breaker: { checked: true, triggered: false } } };
    return base;
  }
  const t1 = i.lock.tier1_line_odds_stakes as TierPick | null, t2 = i.lock.tier2_line_odds_stakes as TierPick | null;
  if (t1) base.cancelled.push(`T1 ${t1.market_code}`);
  if (t2) base.cancelled.push(`T2 ${t2.market_code}`);

  // Tính lại kèo với trụ cột vừa mất (nếu có đủ dữ liệu lúc chốt); không đủ thì chỉ hủy.
  let newT1: TierPick | null = null, newT2: TierPick | null = null;
  const consensus = i.consensus ?? (payload.consensus ?? null) as Consensus | null;   // ưu tiên kèo mới lúc T-15, không có thì dùng kèo lúc chốt và ghi nhãn
  const lam = (payload.lambda_after ?? null) as { h: number; a: number } | null;
  const note = "thay the sau phanh tran T-15 (gay truc doc)";
  if (consensus && lam && (t1 || t2)) {
    let lh = lam.h, la = lam.a;
    for (const side of broken) {
      // Chi tinh he so cho nguoi bi rut han khoi danh sach (khong con ca tren ghe du bi).
      const gone = removed.filter((r) => r.side === side && !L[side].subs.some((s) => nameKey(s.name) === nameKey(r.name)));
      const f = absenceImpact(gone.map((r) => r.role as AbsentPosition), i.coefs);
      if (side === "home") { lh *= f.att; la *= f.def; } else { la *= f.att; lh *= f.def; }
    }
    const cands = modelCandidates(lh, la, marketInput(consensus), DEFAULT_MODEL_WEIGHT, payload.d6 ? D6_SHRINK : 0);
    const re = assignTiers(cands, {
      lineupVerified: true, xgSource: (payload.model_source as string | null) ?? null,
      excludeBacks: [...new Set([...((payload.exclude_backs ?? []) as Side[]), ...broken])],
      demoteBacks: (payload.demote_backs ?? []) as Side[], demoteRqiBacks: (payload.demote_rqi_backs ?? []) as Side[], smartMoney: (payload.smart_money ?? null) as Side | null, marketMoney: (payload.market_money ?? null) as import("./marketFlow.ts").MarketSignals | null,
      stakes: i.stakes, excludeCodes: [t1?.market_code, t2?.market_code].filter((x): x is string => !!x),
    });
    if (t1 && re.tier1) newT1 = { ...re.tier1, note };
    if (t2 && re.tier2 && re.tier2.market !== newT1?.market) newT2 = { ...re.tier2, note };
  }
  base.replaced = [newT1, newT2].filter((x): x is TierPick => !!x);
  const label = `[PHANH TRAN T-15: GAY TRUC DOC ${removed.map((r) => `${r.role} ${r.name} (${r.side === "home" ? "nha" : "khach"})`).join(", ")}]`;
  const codes = [...new Set([...((payload.codes ?? []) as string[]), "E-03"])];
  const effect = base.cancelled.length === 0 ? "none" : base.replaced.length ? "replaced" : "cancelled";
  const alive = !!newT1 || !!newT2;
  base.row = {
    match_id: i.lock.match_id,
    ...(base.cancelled.length === 0 ? {} : {
      tier1_market_code: newT1?.market_code ?? null, tier1_line_odds_stakes: newT1,
      tier2_market_code: newT2?.market_code ?? null, tier2_line_odds_stakes: newT2,
      execution_status: alive ? "FINAL_LOCKED" : "CIRCUIT_BREAKER_CANCELLED",
      risk_level_label: alive ? "HIGH" : "NO_SIGNAL",
    }),
    tier4_score_code_odds_stakes: null,   // gay truc doc: bang ty so tinh tu doi hinh cu, huy
    lockin_payload: { ...payload, parlay_leg: null, codes, labels: [...((payload.labels ?? []) as string[]), label, ...(!i.consensus && base.replaced.length ? ["[KEO THAY THE TINH TU KEO LUC CHOT - KIEM TRA LAI GIA]"] : [])],
      circuit_breaker: { checked: true, triggered: true, effect, broken, removed, cancelled: base.cancelled, replaced: base.replaced.map((p) => p.market_code) } },
  };
  return base;
}

// Bản chụp lúc khóa lệnh, giữ vĩnh viễn (mục 16.2 số 6): kèo, đội hình, LFI, RQI, xác suất. Học lại sau này chỉ được dùng những gì có ở thời điểm này.
function lockSnapshot(stage: G3Stage, f: Record<string, unknown>, brakeLevel: number, consensus: Consensus | null, now: Date) {
  const p = (f.lockin_payload ?? {}) as Record<string, unknown>;
  const fm = (p.formation ?? {}) as { home?: string | null; away?: string | null };
  return {
    stage, locked_at: now.toISOString(), brake_level: brakeLevel,
    picks: { t1: f.tier1_line_odds_stakes ?? null, t2: f.tier2_line_odds_stakes ?? null },
    market: consensus,
    lineups: { home: { formation: fm.home ?? null, starters: f.home_lineup_starters ?? null, subs: f.home_lineup_subs ?? null },
               away: { formation: fm.away ?? null, starters: f.away_lineup_starters ?? null, subs: f.away_lineup_subs ?? null } },
    lfi: { home: f.lfi_home_score ?? null, away: f.lfi_away_score ?? null }, rqi: p.rqi ?? null,
    probabilities: p.cands ?? null, lambda: { before: p.lambda_before ?? null, after: p.lambda_after ?? null },
    inputs: { motivation: p.motivation ?? null, wpf: p.wpf ?? null, tss: p.tss ?? null, sp_edge: p.sp_edge ?? null, defensive_penalty: p.defensive_penalty ?? null, key_fouls_avg: p.key_fouls_avg ?? null, missing: p.inputs_missing ?? null },
    codes: p.codes ?? null,
  };
}

// ------------------------------------------------------------------ chạy GĐ3
export async function runLockin(d: LockinDeps): Promise<LockinReport> {
  const e17 = await d.repo.getFlag(E17_LOCK);
  const locked = e17?.active === true;   // vach do hieu chinh: khong phat tin hieu moi, ve cu van tat toan o GD4b
  // He so vang nguoi da tu hoc; bang chua tao hoac doc loi thi dung he so mac dinh.
  const coefs = (await d.repo.getAbsenceCoefs?.().catch(() => null)) ?? undefined;
  const rep: LockinReport = { e17Locked: locked, considered: 0, written: 0, locked: 0, ticketsCreated: 0, breakers: 0, skipped: [], stoppedEarly: null, notes: [] };
  const iso = (m: number) => new Date(d.now.getTime() + m * 60000).toISOString().replace("Z", "+00:00");
  const horizon = await d.repo.baselinesSince(iso(-30), iso(G3_WINDOW.horizonAfter));
  if (horizon.length === 0) return rep;
  const ids = horizon.map((b) => b.match_id);
  const minsTo = (b: BaselineRow) => (new Date(b.kickoff_time_gmt7).getTime() - d.now.getTime()) / 60000;

  const locks = new Map((await d.repo.lockinsFor(ids)).map((l) => [l.match_id, l]));
  const status = await d.repo.scanStatus(ids, ["G3A", "G3B", "G3C"]);
  const done = (id: string, st: G3Stage) => status.some((r) => r.match_id === id && r.stage === st &&
    (r.ok === true || (r.done_at !== null && d.now.getTime() - new Date(r.done_at).getTime() < retryG3Min(st) * 60000)));
  // Dòng đã FINAL_LOCKED chỉ còn được quét ở G3C (phanh trận). Dòng đã bị phanh hủy thì không quét nữa.
  const due = horizon.flatMap((b) => {
    const exec = locks.get(b.match_id)?.execution_status;
    if (exec === "CIRCUIT_BREAKER_CANCELLED" || exec === "REVOKED") return [];
    const st = stagesG3(minsTo(b)).find((x) => !done(b.match_id, x) && (exec !== "FINAL_LOCKED" || x === "G3C"));
    return st ? [{ b, st }] : [];
  });

  const budget = await ApiBudget.create(d.repo, d.odds, d.now, d.dailyLimit, d.reserve);
  const brakeCache = new Map<string, { stakes: TierStakes; level: number; pnl: number; weekly: string }>();
  const brakeFor = async (dateCompact: string) => {
    const hit = brakeCache.get(dateCompact);
    if (hit) return hit;
    const day = `${dateCompact.slice(0, 4)}-${dateCompact.slice(4, 6)}-${dateCompact.slice(6, 8)}`;
    const from = new Date(new Date(day + "T00:00:00Z").getTime() - 7 * 86400000).toISOString().slice(0, 10);
    const prev = await d.repo.bankrollRange(from, new Date(new Date(day + "T00:00:00Z").getTime() - 86400000).toISOString().slice(0, 10));
    const weekly = weeklyBrake(prev.reduce((s, r) => s + Number(r.pnl_settled), 0));
    const pnl = await d.repo.settledPnlForDate(dateCompact);
    let level = brakeLevel(pnl);
    if (weekly === "halt_and_audit") level = 4; else if (weekly === "start_level_2" && level < 2) level = 2;
    const v = { stakes: tierStakes(level), level, pnl, weekly };
    brakeCache.set(dateCompact, v);
    return v;
  };

  if (due.length > 0) {
    const matcher = new ClubMatcher(await d.repo.loadClubs(), await d.repo.loadAliases());
    const loc = new FixtureLocator(d.repo, d.odds, matcher, d.season, budget);
    try {
      const fxMap = new Map<string, string>();   // match_id -> provider_fixture_id
      for (const { b } of due) {
        const fx = await loc.locate(b);
        if (fx) fxMap.set(b.match_id, fx.provider_fixture_id);
        else rep.skipped.push({ match: String(b.match_title), reason: "khong tim thay tran tren nguon du lieu (ten doi chua ghep hoac khac gio)" });
      }
      // LOI GOC (log 19/12): locate() doc lich tu database nen nguon (LiveScore/ESPN) KHONG biet tran -> khong hoi duoc doi hinh.
      // Nap lich ngay vao chinh nguon truoc khi hoi doi hinh (moi giai+ngay mot lan, da chung voi locate).
      for (const { b } of due) {
        if (!fxMap.has(b.match_id)) continue;
        try { await loc.refreshDay(b.league_code as LeagueCode, new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10)); }
        catch (e) { if (!(e instanceof ProviderError)) throw e; }
      }
      const fxIds = [...new Set(fxMap.values())];
      if (fxIds.length > 0 && budget.left() < Math.ceil(fxIds.length / 20)) throw new OutOfBudget();
      const details = new Map((fxIds.length ? await d.odds.fixtureDetails(fxIds, { lineupsOnly: true }) : []).map((x) => [x.providerFixtureId, x]));

      const clubIds = [...new Set(due.flatMap(({ b }) => { const c = clubIdsFromMatchId(b.match_id, b.league_code); return c ? [c.home, c.away] : []; }))];
      const meta = new Map((await d.repo.clubMeta()).map((m) => [m.club_id, m]));
      const since = new Date(d.now.getTime() - 60 * 86400000).toISOString().slice(0, 10);
      const log = await d.repo.minutesSince(clubIds, since);
      const injuries = await (d.repo.unavailableSince?.(clubIds, since) ?? Promise.resolve([])).catch(() => []);
      const extraLog = await (d.repo.extraMinutesSince?.(clubIds, since) ?? Promise.resolve([])).catch(() => []);
      const departed = await (d.repo.transfersOut?.(clubIds) ?? Promise.resolve([])).catch(() => []);
      const trackings = new Map((await d.repo.trackingFor(due.map((x) => x.b.match_id))).map((t) => [t.match_id, t]));
      const finishedByLeague = new Map<string, Awaited<ReturnType<Repo["finishedFixtures"]>>>();
      const matchesSince = async (clubId: string, league: string, since: string): Promise<number> => {
        if (!finishedByLeague.has(league)) finishedByLeague.set(league, await d.repo.finishedFixtures(league, d.season));
        return finishedByLeague.get(league)!.filter((f) => (f.home_club_id === clubId || f.away_club_id === clubId) && f.kickoff_utc.slice(0, 10) >= since).length;
      };
      const d6Of = async (m: ClubMeta | undefined, club: string, league: string) =>
        !!m?.coach_since && new Date(m.coach_since).getTime() > d.now.getTime() - 120 * 86400000 && coachChangeActive(await matchesSince(club, league, m.coach_since));

      for (const { b, st } of due) {
        const fxId = fxMap.get(b.match_id);
        if (!fxId) continue;
        rep.considered++;
        {
          const lu = details.get(fxId)?.lineups ?? null;
          const dg = (d.odds as { lineupDiag?: Map<string, string> }).lineupDiag?.get(fxId);
          rep.notes!.push(`${b.match_title} | ${st} | con ${Math.round(minsTo(b))} phut | doi hinh: ${lu ? "du 11+11" : "CHUA CO"}${dg ? " | " + dg : ""}`);
        }
        try {
          const cl = clubIdsFromMatchId(b.match_id, b.league_code)!;
          const dateC = dateUtc(new Date(b.kickoff_time_gmt7));
          const brake = await brakeFor(dateC);
          const prior = locks.get(b.match_id);
          if (st === "G3C" && prior?.execution_status === "FINAL_LOCKED") {
            let fresh: Consensus | null = null;
            try { const bk = await loc.oddsFor(b, fxId); fresh = bk ? buildConsensus(bk) : null; }
            catch (e) { if (!(e instanceof OutOfBudget) && !(e instanceof ProviderError)) throw e; }   // lỗi kèo không được chặn việc hủy lệnh
            const out = evaluateBreaker({ lock: prior, lineups: details.get(fxId)?.lineups ?? null, stakes: brake.stakes, consensus: fresh, coefs });
            if (!out.checked) { await d.repo.logScans([{ match_id: b.match_id, stage: st, ok: false, note: "chua co doi hinh T-15" }]); continue; }
            if (out.row) { await d.repo.upsertLockins([out.row]); locks.set(b.match_id, { ...prior, ...out.row } as LockinRow); }
            if (out.broken.length > 0) {
              rep.breakers++;
              await cancelBrokenTickets(d, b.match_id, dateC, locks);
            }
            await d.repo.logScans([{ match_id: b.match_id, stage: st, ok: true }]);
            rep.written++;
            continue;
          }
          const books = await loc.oddsFor(b, fxId);
          const consensus = books ? buildConsensus(books) : null;
          let motivation: MotivationReport = NO_MOTIVATION;
          try {
            motivation = await computeMotivation({ repo: d.repo, now: d.now, season: d.season, providerName: d.odds.name, refreshDay: (lg, day) => loc.refreshDay(lg as LeagueCode, day) }, b);
          } catch (e) { motivation = { ...NO_MOTIVATION, status: "THIEU_DU_LIEU", note: `loi tinh dong luc: ${String(e).slice(0, 120)}` }; }
          const table = (await d.repo.correctScoreFor?.([b.match_id]).catch(() => []))?.[0]?.scores;
          const ev = evaluateMatch({
            motivation, scores: table, coefs,
            b, lineups: details.get(fxId)?.lineups ?? null, consensus, tracking: trackings.get(b.match_id) ?? null,
            homeClub: cl.home, awayClub: cl.away, log, injuries, extraLog, departed, kickoff: new Date(b.kickoff_time_gmt7), stakes: brake.stakes,
            d6: { home: await d6Of(meta.get(cl.home), cl.home, b.league_code), away: await d6Of(meta.get(cl.away), cl.away, b.league_code) },
            styles: { home: meta.get(cl.home)?.style_note ?? null, away: meta.get(cl.away)?.style_note ?? null },
            extra: d.extra ? await d.extra(b, cl).catch(() => null) : null,
          });
          // E-05: trần vốn ngày. Mỗi trận xét riêng theo thứ tự thời gian (không sắp lại được vì các trận chốt ở giờ khác nhau).
          if (/^C[123]$/.test(b.league_code)) {
            if (!finishedByLeague.has(b.league_code)) finishedByLeague.set(b.league_code, await d.repo.finishedFixtures(b.league_code, d.season));
            const note = firstLegLabel(finishedByLeague.get(b.league_code)!, cl.home, cl.away, new Date(b.kickoff_time_gmt7));
            if (note) ev.labels.push(note);
          }
          const fields = ev.fields;
          if (locked) {
            fields.tier1_market_code = null; fields.tier1_line_odds_stakes = null; fields.tier2_market_code = null; fields.tier2_line_odds_stakes = null; fields.tier4_score_code_odds_stakes = null;
            ev.codes.push("E-17"); ev.labels.push("E-17: vach do hieu chinh, he thong dung phat tin hieu");
            const pl = fields.lockin_payload as Record<string, unknown>;
            pl.codes = ev.codes; pl.labels = ev.labels; pl.parlay_leg = null;
            fields.risk_level_label = "NO_SIGNAL"; ev.pickStake = 0;
          }
          if (ev.pickStake > 0) {
            const openRows = [...locks.values()].filter((l) => l.match_id !== b.match_id && l.execution_status === "FINAL_LOCKED" && l.match_id.startsWith(dateC));
            const open = openRows.reduce((s, l) => s + Number((l.tier1_line_odds_stakes as { stake?: number } | null)?.stake ?? 0) + Number((l.tier2_line_odds_stakes as { stake?: number } | null)?.stake ?? 0), 0);
            const edge = Math.max(Number((fields.tier1_line_odds_stakes as { edge?: number } | null)?.edge ?? 0), Number((fields.tier2_line_odds_stakes as { edge?: number } | null)?.edge ?? 0));
            const cap = capByDailyBankroll([{ matchId: b.match_id, edge, stake: ev.pickStake }], availableBankroll(brake.pnl, open));
            if (cap.dropped.length) {
              fields.tier1_market_code = null; fields.tier1_line_odds_stakes = null; fields.tier2_market_code = null; fields.tier2_line_odds_stakes = null;
              fields.tier4_score_code_odds_stakes = null;
              ev.codes.push("E-05"); ev.labels.push("E-05: het von ngay, bo tin hieu");
              (fields.lockin_payload as Record<string, unknown>).codes = ev.codes; (fields.lockin_payload as Record<string, unknown>).labels = ev.labels;
              fields.risk_level_label = "NO_SIGNAL";
            }
          }
          const lock = (st === "G3B" || st === "G3C") && ev.verified;   // G3C chỉ chốt muộn khi đội hình mới hiện ra sát giờ
          const row = { ...fields, execution_status: lock ? "FINAL_LOCKED" : ev.verified ? "T1H_LINEUP_VERIFIED" : "PENDING",
            ...(lock ? { lock_timestamp: d.now.toISOString(), lock_snapshot: lockSnapshot(st, fields, brake.level, consensus, d.now) } : {}) };
          await d.repo.upsertLockins([row]);
          locks.set(b.match_id, { ...(locks.get(b.match_id) ?? {}), ...row } as LockinRow);
          if (consensus) await d.repo.upsertOddsSnapshots([{
            match_id: b.match_id, captured_at: d.now.toISOString(), stage: G3_SNAPSHOT[st], bookmaker: "CONSENSUS",
            handicap: consensus.handicap, odds_home: consensus.oddsHome, odds_away: consensus.oddsAway,
            overunder: consensus.overunder, odds_over: consensus.oddsOver, odds_under: consensus.oddsUnder,
            odds_1x2: consensus.probs ? { ...consensus.probs, odds: consensus.x12Odds, books: consensus.books, book_names: consensus.names, devig: true } : null, source: d.odds.name }]);
          await d.repo.logScans([{ match_id: b.match_id, stage: st, ok: ev.verified, note: ev.verified ? undefined : "chua co doi hinh" }]);
          rep.written++; if (lock) rep.locked++;
        } catch (e) {
          if (e instanceof OutOfBudget) throw e;
          if (e instanceof ProviderError && (e.kind === "plan" || e.kind === "auth" || e.kind === "rate")) throw e;
          rep.skipped.push({ match: String(b.match_title), reason: String(e) });
          try { await d.repo.recordError("E-13", b.match_id, st, { message: String(e) }); } catch { /* bo qua */ }
        }
      }
    } catch (e) {
      if (e instanceof OutOfBudget || e instanceof ProviderError) rep.stoppedEarly = (e as Error).message; else throw e;
    }
  }

  rep.ticketsCreated = locked ? 0 : await maintainParlays(d, horizon, locks, brakeFor);
  await upsertBankroll(d, horizon, locks, brakeFor);
  await flushUsage(d.repo, [d.odds], d.now);
  return rep;
}

// Phanh trận: vé xiên LOCKED có một chân thuộc trận gãy trục dọc thì hủy (CANCELLED, hoàn vốn), gỡ tham chiếu vé khỏi các trận.
async function cancelBrokenTickets(d: LockinDeps, matchId: string, dateC: string, locks: Map<string, LockinRow>): Promise<void> {
  const day = `${dateC.slice(0, 4)}-${dateC.slice(4, 6)}-${dateC.slice(6, 8)}`;
  const { tickets, legs } = await d.repo.parlaysForDate(day);
  for (const t of tickets.filter((x) => x.status === "LOCKED")) {
    const mine = legs.filter((l) => l.ticket_id === t.ticket_id);
    if (!mine.some((l) => l.match_id === matchId)) continue;   // chân nằm trong trận gãy trục dọc: vé không còn an toàn
    await d.repo.upsertParlays([{ ...t, status: "CANCELLED", result_pnl: 0 }], []);
    for (const l of mine) {
      const patch = t.tier === 3 ? { tier3_parlay_code_odds_stakes: null } : { tier4_special_code_stakes: null };
      await d.repo.upsertLockins([{ match_id: l.match_id, ...patch }]);
      const cur = locks.get(l.match_id);
      if (cur) locks.set(l.match_id, { ...cur, ...patch } as LockinRow);
    }
  }
}

// ------------------------------------------------------------------ xiên Tầng 3/4
async function maintainParlays(d: LockinDeps, horizon: BaselineRow[], locks: Map<string, LockinRow>, brakeFor: (dc: string) => Promise<{ stakes: TierStakes; level: number; pnl: number }>): Promise<number> {
  let created = 0;
  const dates = [...new Set(horizon.map((b) => dateUtc(new Date(b.kickoff_time_gmt7))))];
  for (const dc of dates) {
    const day = `${dc.slice(0, 4)}-${dc.slice(4, 6)}-${dc.slice(6, 8)}`;
    const brake = await brakeFor(dc);
    if (brake.stakes.halted || (brake.stakes.t3 <= 0 && brake.stakes.t4 <= 0)) continue;
    const { tickets, legs } = await d.repo.parlaysForDate(day);
    const live = tickets.filter((t) => t.status === "LOCKED" || t.status === "SETTLED");
    const usedBy = (tier: number) => new Set(legs.filter((l) => live.some((t) => t.ticket_id === l.ticket_id && t.tier === tier)).map((l) => l.match_id));
    const pool = (tier: 3 | 4): PoolLeg[] => horizon.flatMap((b): PoolLeg[] => {
      const lk = locks.get(b.match_id);
      const ko = new Date(b.kickoff_time_gmt7);
      const leg = (lk?.lockin_payload as { parlay_leg?: { marketCode: string; odds: number; pFinal: number; edge: number } | null } | undefined)?.parlay_leg;
      if (!lk || !lk.official_lineup_check || !leg || dateUtc(ko) !== dc || usedBy(tier).has(b.match_id)) return [];
      if ((ko.getTime() - d.now.getTime()) / 60000 <= PARLAY.lockMinutesBeforeFirstKickoff) return [];
      return [{ matchId: b.match_id, kickoff: ko, odds: leg.odds, pFinal: leg.pFinal, edge: leg.edge, lineupVerified: true, marketCode: leg.marketCode }];
    });
    const openStake = live.reduce((s, t) => s + Number(t.stake_coin ?? 0), 0);
    let avail = availableBankroll(brake.pnl, openStake);
    for (const tier of [3, 4] as const) {
      const stake = tier === 3 ? brake.stakes.t3 : brake.stakes.t4;
      if (stake <= 0) continue;
      let n = tickets.filter((t) => t.tier === tier).length;
      for (const t of buildTickets(pool(tier), tier)) {
        if (avail < stake) break;
        const first = Math.min(...t.legs.map((l) => l.kickoff.getTime()));
        n++;
        const id = `${dc}_T${tier}_${String(n).padStart(3, "0")}`;
        await d.repo.upsertParlays([{ ticket_id: id, ticket_date: day, tier, legs: t.legs.length, gross_odds: t.gross, total_edge: t.totalEdge, stake_coin: stake, status: "LOCKED",
          locked_at: d.now.toISOString(), deadline_at: new Date(first - PARLAY.lockMinutesBeforeFirstKickoff * 60000).toISOString(), result_pnl: null }],
          t.legs.map((l) => ({ ticket_id: id, match_id: l.matchId, market_code: l.marketCode, odds: l.odds, p_final: l.pFinal, edge: l.edge })));
        const info = { ticket_id: id, legs: t.legs.map((l) => l.matchId), gross_odds: t.gross, total_edge: t.totalEdge, stake };
        for (const l of t.legs) {
          const patch = tier === 3 ? { tier3_parlay_code_odds_stakes: info } : { tier4_special_code_stakes: info };
          await d.repo.upsertLockins([{ match_id: l.matchId, ...patch }]);
          locks.set(l.matchId, { ...(locks.get(l.matchId) as LockinRow), ...patch });
        }
        avail -= stake; created++;
      }
    }
  }
  return created;
}

async function upsertBankroll(d: LockinDeps, horizon: BaselineRow[], locks: Map<string, LockinRow>, brakeFor: (dc: string) => Promise<{ stakes: TierStakes; level: number; pnl: number; weekly: string }>) {
  for (const dc of [...new Set(horizon.map((b) => dateUtc(new Date(b.kickoff_time_gmt7))))]) {
    const brake = await brakeFor(dc);
    const ids = horizon.filter((b) => dateUtc(new Date(b.kickoff_time_gmt7)) === dc).map((b) => b.match_id);
    const audited = new Set((await d.repo.auditsFor(ids)).filter((a) => a.net_pnl_coin !== null && a.net_pnl_coin !== undefined).map((a) => a.match_id));
    const open = ids.reduce((s, id) => {
      const l = locks.get(id);
      if (!l || l.execution_status !== "FINAL_LOCKED" || audited.has(id)) return s;
      return s + Number((l.tier1_line_odds_stakes as { stake?: number } | null)?.stake ?? 0) + Number((l.tier2_line_odds_stakes as { stake?: number } | null)?.stake ?? 0);
    }, 0);
    await d.repo.upsertBankroll({ bankroll_date: `${dc.slice(0, 4)}-${dc.slice(4, 6)}-${dc.slice(6, 8)}`, starting_coin: DAILY_BANKROLL, pnl_settled: brake.pnl, open_stakes: open, brake_level: brake.level, weekly_brake: brake.weekly });
  }
}
export type { ParlayTicketRow, ParlayLegRow };
