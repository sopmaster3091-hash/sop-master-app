// GD3 Lock-in: khoảng T-110 đến T-15 phút. G3A (khi đội hình hiện ra, T-110..T-45): xác minh đội hình, tính Edge, ra Tầng 1/2 tạm.
// G3B (T-45..T-15, khoảng T-30): chốt FINAL_LOCKED. Tầng 3/4 (xiên) chốt ngay khi mọi chân có đội hình, trước giờ đá chân đầu 5 phút.
// Nguyên tắc: thiếu dữ liệu thì ghi thiếu, không điền thay (D1). Dòng đã FINAL_LOCKED không bị ghi đè (bất biến).
import { STAGE_OFFSETS_MIN } from "../scheduler.ts";
import { ClubMatcher } from "../clubMatch.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureDetail, FixtureProvider, OddsProvider } from "../providers/types.ts";
import type { BaselineRow, ClubMeta, LockinRow, MinuteRow, ParlayLegRow, ParlayTicketRow, Repo, TrackingRow } from "../repo.ts";
import {
  assignTiers, brakeLevel, buildTickets, candidateCode, capByDailyBankroll, coachChangeActive, D6_SHRINK, dateUtc, DEFAULT_MODEL_WEIGHT,
  DAILY_BANKROLL, e07XgMultiplier, modelCandidates, PARLAY, rule_checkCoreAxis, rule_checkLfi, rule_checkRqi, tierStakes, weeklyBrake,
  availableBankroll,
} from "../../engine/index.ts";
import type { Candidate, PoolLeg, Side, TierStakes } from "../../engine/index.ts";
import { MISSING } from "./baseline.ts";
import { buildConsensus, marketInput, TRAP_LABEL } from "./oddsAnalysis.ts";
import type { Consensus } from "./oddsAnalysis.ts";
import { analyzeSquad, withRoles } from "./squad.ts";
import type { LineupPlayer, SquadResult } from "./squad.ts";
import { lambdasOf } from "./tracking.ts";
import { ApiBudget } from "./apiBudget.ts";
import { clubIdsFromMatchId, FixtureLocator, OutOfBudget } from "./fixtureLocator.ts";
import { flushUsage } from "./providers.ts";

export type G3Stage = "G3A" | "G3B";
// GĐ3 (file đề xuất, mục 18): ĐÚNG 2 lần quét, T-1h (G3A) và T-30p (G3B), rồi lên kèo. Cửa sổ sau mỗi mốc để cron còn thử lại.
export const G3_WINDOW = { horizonAfter: 240 } as const;
const G3_SLACK_MIN: Record<G3Stage, number> = { G3A: 25, G3B: 20 };
export const RETRY_G3_MIN = 10;
export const G3_SNAPSHOT: Record<G3Stage, "T1H" | "T30M"> = { G3A: "T1H", G3B: "T30M" };

export function pickStageG3(minutesToKickoff: number): G3Stage | null {
  for (const st of ["G3A", "G3B"] as const) {
    const off = STAGE_OFFSETS_MIN[st];
    if (minutesToKickoff <= off && minutesToKickoff > off - G3_SLACK_MIN[st]) return st;
  }
  return null;
}

export interface LockinDeps { repo: Repo; odds: OddsProvider & FixtureProvider; now: Date; season: string; dailyLimit?: number; reserve?: number }
export interface LockinReport {
  considered: number; written: number; locked: number; ticketsCreated: number;
  skipped: { match: string; reason: string }[]; stoppedEarly: string | null;
}

// ------------------------------------------------------------------ đánh giá một trận (hàm thuần)
export interface EvalInput {
  b: BaselineRow; lineups: FixtureDetail["lineups"]; consensus: Consensus | null; tracking: TrackingRow | null;
  homeClub: string; awayClub: string; log: MinuteRow[]; kickoff: Date; stakes: TierStakes; d6: { home: boolean; away: boolean };
}
export interface EvalOutput {
  verified: boolean; fields: Record<string, unknown>; codes: string[]; labels: string[];
  leg: { marketCode: string; odds: number; pFinal: number; edge: number } | null; pickStake: number;
}

const strip = (p: LineupPlayer) => ({ id: p.id, name: p.name, pos: p.pos, grid: p.grid, number: p.number ?? null, role: p.role });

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
  const sqH = analyzeSquad({ clubId: i.homeClub, starters: hs, subs: L.home.subs, log: i.log, kickoff });
  const sqA = analyzeSquad({ clubId: i.awayClub, starters: as, subs: L.away.subs, log: i.log, kickoff });

  const excludeBacks: Side[] = [], demoteBacks: Side[] = [];
  const axis = (sq: SquadResult) => (sq.coreAbsent ? rule_checkCoreAxis(sq.coreAbsent) : null);
  const axH = axis(sqH), axA = axis(sqA);
  if (axH) { excludeBacks.push("home"); codes.push("E-03"); labels.push(`${axH.label} (nha)`); }
  if (axA) { excludeBacks.push("away"); if (!codes.includes("E-03")) codes.push("E-03"); labels.push(`${axA.label} (khach)`); }

  let lh = lam?.h ?? null, la = lam?.a ?? null;
  const e07 = (sq: SquadResult) => (sq.lfi !== null ? rule_checkLfi(sq.lfi) : null);
  const lfiH = e07(sqH), lfiA = e07(sqA);
  if (lh !== null && la !== null) {
    if (sqH.impact !== null) lh *= Math.max(0.7, 1 + sqH.impact);
    if (sqA.impact !== null) la *= Math.max(0.7, 1 + sqA.impact);
    if (lfiH) { lh *= e07XgMultiplier(0.5); demoteBacks.push("home"); }
    if (lfiA) { la *= e07XgMultiplier(0.5); demoteBacks.push("away"); }
    const e09H = sqH.rqi !== null ? rule_checkRqi(sqH.rqi) : null, e09A = sqA.rqi !== null ? rule_checkRqi(sqA.rqi) : null;
    if (e09H) { lh = Math.max(0.05, lh - 0.125); la += 0.125; codes.push("E-09"); labels.push(`${e09H.label} (nha)`); }
    if (e09A) { la = Math.max(0.05, la - 0.125); lh += 0.125; if (!codes.includes("E-09")) codes.push("E-09"); labels.push(`${e09A.label} (khach)`); }
  }
  if (lfiH) { codes.push("E-07"); labels.push("LFI cao (nha)"); }
  if (lfiA) { if (!codes.includes("E-07")) codes.push("E-07"); labels.push("LFI cao (khach)"); }

  const tp = (i.tracking?.tracking_payload ?? {}) as { trap_upper?: Side | null; towards?: Side | null };
  if (i.tracking?.trap_odds_warning === TRAP_LABEL && tp.trap_upper) {
    excludeBacks.push(tp.trap_upper); codes.push("E-04"); labels.push(`${TRAP_LABEL} (cua tren: ${tp.trap_upper === "home" ? "nha" : "khach"})`);
  }
  const d6 = i.d6.home || i.d6.away;
  if (d6) { codes.push("E-10"); labels.push("D6: doi HLV trong 3 tran, bien an toan 10%"); }

  const cands: Candidate[] = lh !== null && la !== null && i.consensus
    ? modelCandidates(lh, la, marketInput(i.consensus), DEFAULT_MODEL_WEIGHT, d6 ? D6_SHRINK : 0) : [];
  if (cands.length === 0) { labels.push(MISSING + " (keo hoac xG nen)"); }

  const tiers = assignTiers(cands, { lineupVerified: true, xgSource: (i.b.xg_source as string | null) ?? null, excludeBacks, demoteBacks, smartMoney: tp.towards ?? null, stakes: i.stakes });
  codes.push(...tiers.codes.filter((c) => !codes.includes(c))); labels.push(...tiers.labels);

  const allowed = cands.filter((c) => !(c.backs && excludeBacks.includes(c.backs)));
  const legCand = i.stakes.t3 > 0 || i.stakes.t4 > 0
    ? allowed.filter((c) => c.pFinal >= PARLAY.legMinProb && c.edge >= PARLAY.legMinEdge).sort((a, b) => b.edge - a.edge)[0] ?? null : null;
  const pickStake = (tiers.tier1?.stake ?? 0) + (tiers.tier2?.stake ?? 0);
  const rqiMin = [sqH.rqi, sqA.rqi].filter((x): x is number => x !== null);
  const coreText = (sq: SquadResult, ax: typeof axH) => (sq.coreAbsent === null ? "[THIEU DU LIEU]" : ax ? "[CANH BAO GAY TRUC DOC]" : "OK");
  const noPick = !tiers.tier1 && !tiers.tier2;
  const risk = noPick ? "NO_SIGNAL" : codes.filter((c) => c !== "E-12").length === 0 ? "LOW" : codes.length === 1 ? "MEDIUM" : "HIGH";

  const top3 = [...cands].sort((a, b) => b.pFinal - a.pFinal).slice(0, 3).map((c) => ({
    market_code: candidateCode(c), odds: c.odds, p_final: c.pFinal, p_market: c.pMarket, p_model: c.pModel, edge: c.edge }));

  return {
    verified, codes, labels, leg: legCand ? { marketCode: candidateCode(legCand), odds: legCand.odds, pFinal: legCand.pFinal, edge: legCand.edge } : null, pickStake,
    fields: {
      ...base,
      core_axis_sanity: `nha: ${coreText(sqH, axH)} | khach: ${coreText(sqA, axA)}`,
      lineup_depth_rqi: rqiMin.length ? Math.min(...rqiMin) : null,
      home_lineup_starters: hs.map(strip), home_lineup_subs: L.home.subs, away_lineup_starters: as.map(strip), away_lineup_subs: L.away.subs,
      tactical_synergy_note: `So do: ${L.home.formation ?? "?"} vs ${L.away.formation ?? "?"}. Doi dau phong cach: ${MISSING}`,
      tier1_market_code: tiers.tier1?.market_code ?? null, tier1_line_odds_stakes: tiers.tier1 ?? null,
      tier2_market_code: tiers.tier2?.market_code ?? null, tier2_line_odds_stakes: tiers.tier2 ?? null,
      top3_predictions_summary: top3.length ? top3 : null,
      risk_level_label: risk,
      lfi_home_score: sqH.lfi, lfi_away_score: sqA.lfi,
      lockin_payload: {
        formation: { home: L.home.formation ?? null, away: L.away.formation ?? null },
        codes, labels, lambda_before: lam, lambda_after: lh !== null && la !== null ? { h: lh, a: la } : null, rqi: { home: sqH.rqi, away: sqA.rqi },
        absent_usual: { home: sqH.absentNames, away: sqA.absentNames }, squad_notes: { home: sqH.notes, away: sqA.notes },
        model_source: i.b.xg_source ?? null, parlay_leg: legCand ? { marketCode: candidateCode(legCand), odds: legCand.odds, pFinal: legCand.pFinal, edge: legCand.edge } : null,
        unavailable: ["WPF thoi tiet", "TSS doi dau phong cach", "CCRI the", "loi phong ngu", "Formula 6 dong luc"],
      },
    },
  };
}

// ------------------------------------------------------------------ chạy GĐ3
export async function runLockin(d: LockinDeps): Promise<LockinReport> {
  const rep: LockinReport = { considered: 0, written: 0, locked: 0, ticketsCreated: 0, skipped: [], stoppedEarly: null };
  const iso = (m: number) => new Date(d.now.getTime() + m * 60000).toISOString().replace("Z", "+00:00");
  const horizon = await d.repo.baselinesSince(iso(-30), iso(G3_WINDOW.horizonAfter));
  if (horizon.length === 0) return rep;
  const ids = horizon.map((b) => b.match_id);
  const minsTo = (b: BaselineRow) => (new Date(b.kickoff_time_gmt7).getTime() - d.now.getTime()) / 60000;

  const locks = new Map((await d.repo.lockinsFor(ids)).map((l) => [l.match_id, l]));
  const status = await d.repo.scanStatus(ids, ["G3A", "G3B"]);
  const done = (id: string, st: G3Stage) => status.some((r) => r.match_id === id && r.stage === st &&
    (r.ok === true || (r.done_at !== null && d.now.getTime() - new Date(r.done_at).getTime() < RETRY_G3_MIN * 60000)));
  const due = horizon.flatMap((b) => {
    const st = pickStageG3(minsTo(b));
    return st && locks.get(b.match_id)?.execution_status !== "FINAL_LOCKED" && !done(b.match_id, st) ? [{ b, st }] : [];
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
        else rep.skipped.push({ match: String(b.match_title), reason: "khong tim thay tran tren API-Football" });
      }
      const fxIds = [...new Set(fxMap.values())];
      if (fxIds.length > 0 && budget.left() < Math.ceil(fxIds.length / 20)) throw new OutOfBudget();
      const details = new Map((fxIds.length ? await d.odds.fixtureDetails(fxIds, { lineupsOnly: true }) : []).map((x) => [x.providerFixtureId, x]));

      const clubIds = [...new Set(due.flatMap(({ b }) => { const c = clubIdsFromMatchId(b.match_id, b.league_code); return c ? [c.home, c.away] : []; }))];
      const meta = new Map((await d.repo.clubMeta()).map((m) => [m.club_id, m]));
      const log = await d.repo.minutesSince(clubIds, new Date(d.now.getTime() - 21 * 86400000).toISOString().slice(0, 10));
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
        try {
          const cl = clubIdsFromMatchId(b.match_id, b.league_code)!;
          const dateC = dateUtc(new Date(b.kickoff_time_gmt7));
          const brake = await brakeFor(dateC);
          const books = await loc.oddsFor(b, fxId);
          const consensus = books ? buildConsensus(books) : null;
          const ev = evaluateMatch({
            b, lineups: details.get(fxId)?.lineups ?? null, consensus, tracking: trackings.get(b.match_id) ?? null,
            homeClub: cl.home, awayClub: cl.away, log, kickoff: new Date(b.kickoff_time_gmt7), stakes: brake.stakes,
            d6: { home: await d6Of(meta.get(cl.home), cl.home, b.league_code), away: await d6Of(meta.get(cl.away), cl.away, b.league_code) },
          });
          // E-05: trần vốn ngày. Mỗi trận xét riêng theo thứ tự thời gian (không sắp lại được vì các trận chốt ở giờ khác nhau).
          const fields = ev.fields;
          if (ev.pickStake > 0) {
            const openRows = [...locks.values()].filter((l) => l.match_id !== b.match_id && l.execution_status === "FINAL_LOCKED" && l.match_id.startsWith(dateC));
            const open = openRows.reduce((s, l) => s + Number((l.tier1_line_odds_stakes as { stake?: number } | null)?.stake ?? 0) + Number((l.tier2_line_odds_stakes as { stake?: number } | null)?.stake ?? 0), 0);
            const edge = Math.max(Number((fields.tier1_line_odds_stakes as { edge?: number } | null)?.edge ?? 0), Number((fields.tier2_line_odds_stakes as { edge?: number } | null)?.edge ?? 0));
            const cap = capByDailyBankroll([{ matchId: b.match_id, edge, stake: ev.pickStake }], availableBankroll(brake.pnl, open));
            if (cap.dropped.length) {
              fields.tier1_market_code = null; fields.tier1_line_odds_stakes = null; fields.tier2_market_code = null; fields.tier2_line_odds_stakes = null;
              ev.codes.push("E-05"); ev.labels.push("E-05: het von ngay, bo tin hieu");
              (fields.lockin_payload as Record<string, unknown>).codes = ev.codes; (fields.lockin_payload as Record<string, unknown>).labels = ev.labels;
              fields.risk_level_label = "NO_SIGNAL";
            }
          }
          const lock = st === "G3B" && ev.verified;
          const row = { ...fields, execution_status: lock ? "FINAL_LOCKED" : ev.verified ? "T1H_LINEUP_VERIFIED" : "PENDING",
            ...(lock ? { lock_timestamp: d.now.toISOString(), lock_snapshot: { stage: st, picks: { t1: fields.tier1_line_odds_stakes, t2: fields.tier2_line_odds_stakes }, brake_level: brake.level, consensus: consensus ? { handicap: consensus.handicap, overunder: consensus.overunder, probs: consensus.probs } : null } } : {}) };
          await d.repo.upsertLockins([row]);
          locks.set(b.match_id, { ...(locks.get(b.match_id) ?? {}), ...row } as LockinRow);
          if (consensus) await d.repo.upsertOddsSnapshots([{
            match_id: b.match_id, captured_at: d.now.toISOString(), stage: G3_SNAPSHOT[st], bookmaker: "CONSENSUS",
            handicap: consensus.handicap, odds_home: consensus.oddsHome, odds_away: consensus.oddsAway,
            overunder: consensus.overunder, odds_over: consensus.oddsOver, odds_under: consensus.oddsUnder,
            odds_1x2: consensus.probs ? { ...consensus.probs, odds: consensus.x12Odds, books: consensus.books, devig: true } : null, source: d.odds.name }]);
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

  rep.ticketsCreated = await maintainParlays(d, horizon, locks, brakeFor);
  await upsertBankroll(d, horizon, locks, brakeFor);
  await flushUsage(d.repo, [d.odds], d.now);
  return rep;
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
