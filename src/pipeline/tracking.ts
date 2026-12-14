// GD2 Tracking: 2 mốc quét kèo trước giờ đá (G2A ~T-3h, G2B ~T-2h, cửa sổ 80-195 phút, đặc tả 15.5 + ghi chú 18.2).
// Lấy kèo nhiều nhà cái từ API-Football (theo lô giải+ngày), gom thành dòng đồng thuận, tính Edge đa thị trường
// (1X2, Chấp, Tài/Xỉu) so với Poisson GĐ1, so sánh hai mốc để ra tín hiệu biến động và bẫy odds R5.
// Số liệu thiếu ghi rõ là thiếu, không điền thay (D1). Chạy ở GitHub Actions (scripts/run-live.ts).
import { STAGE_OFFSETS_MIN } from "../scheduler.ts";
import { ClubMatcher } from "../clubMatch.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureProvider, OddsProvider } from "../providers/types.ts";
import type { BaselineRow, Repo } from "../repo.ts";
import { MISSING, OK_STATUS } from "./baseline.ts";
import { hongKong } from "./openingOdds.ts";
import { buildConsensus, crossCheck, marketInput, movement, THRESH_G2 } from "./oddsAnalysis.ts";
import type { PrevPoint } from "./oddsAnalysis.ts";
import { DEFAULT_MODEL_WEIGHT, modelCandidates } from "../../engine/index.ts";
import { flushUsage } from "./providers.ts";
import { ApiBudget } from "./apiBudget.ts";
import { clubIdsFromMatchId, FixtureLocator, OutOfBudget } from "./fixtureLocator.ts";

export { clubIdsFromMatchId };
export type G2Stage = "G2A" | "G2B";
export const SNAPSHOT_STAGE: Record<G2Stage, "T3H" | "T2H"> = { G2A: "T3H", G2B: "T2H" };
export const CONSENSUS = "CONSENSUS";
// GĐ2 (file đề xuất, mục 18): ĐÚNG 2 lần quét, T-3h (G2A) và T-2h (G2B). Mỗi mốc có cửa sổ 30 phút phía sau mốc để cron 15 phút còn thử lại.
export const WINDOW_MIN = { stopBeforeKickoff: 90, maxBeforeKickoff: 180 } as const;
const G2_SLACK_MIN = 30;
export const RETRY_AFTER_MIN = 15;

export interface TrackingDeps { repo: Repo; odds: OddsProvider & FixtureProvider; now: Date; season: string; dailyLimit?: number; reserve?: number }
export interface TrackingReport { considered: number; tracked: number; skipped: { match: string; reason: string }[]; stoppedEarly: string | null }

export function pickStage(minutesToKickoff: number): G2Stage | null {
  for (const st of ["G2A", "G2B"] as const) {
    const off = STAGE_OFFSETS_MIN[st];
    if (minutesToKickoff <= off && minutesToKickoff > off - G2_SLACK_MIN) return st;
  }
  return null;
}

export const lambdasOf = (b: BaselineRow): { h: number; a: number } | null => {
  const h = Number(b.xg_home_baseline), a = Number(b.xg_away_baseline);
  return Number.isFinite(h) && Number.isFinite(a) && h > 0 && a > 0 ? { h, a } : null;
};

export async function runTracking(d: TrackingDeps): Promise<TrackingReport> {
  const report: TrackingReport = { considered: 0, tracked: 0, skipped: [], stoppedEarly: null };
  const iso = (m: number) => new Date(d.now.getTime() + m * 60000).toISOString().replace("Z", "+00:00");
  const baselines = await d.repo.baselinesSince(iso(WINDOW_MIN.stopBeforeKickoff), iso(WINDOW_MIN.maxBeforeKickoff));
  if (baselines.length === 0) return report;

  const budget = await ApiBudget.create(d.repo, d.odds, d.now, d.dailyLimit, d.reserve);
  const status = await d.repo.scanStatus(baselines.map((b) => b.match_id), ["G2A", "G2B"]);
  const isDone = (id: string, st: G2Stage) => status.some((r) => r.match_id === id && r.stage === st &&
    (r.ok === true || (r.done_at !== null && d.now.getTime() - new Date(r.done_at).getTime() < RETRY_AFTER_MIN * 60000)));
  const matcher = new ClubMatcher(await d.repo.loadClubs(), await d.repo.loadAliases());
  const loc = new FixtureLocator(d.repo, d.odds, matcher, d.season, budget);

  for (const b of baselines) {
    const ko = new Date(b.kickoff_time_gmt7);
    const stage = pickStage((ko.getTime() - d.now.getTime()) / 60000);
    if (!stage || isDone(b.match_id, stage)) continue;
    report.considered++;
    const label = b.match_title as string;
    try {
      const fx = await loc.locate(b);
      if (!fx) {
        report.skipped.push({ match: label, reason: "khong tim thay tran tren API-Football (ten doi chua ghep hoac khac gio)" });
        await d.repo.logScans([{ match_id: b.match_id, stage, ok: false, note: "khong tim thay fixture" }]);
        continue;
      }
      const books = await loc.oddsFor(b, fx.provider_fixture_id);
      const c = books ? buildConsensus(books) : null;
      if (!c || (c.handicap === null && c.overunder === null && c.probs === null)) {
        report.skipped.push({ match: label, reason: "nguon chua co keo cho tran nay" });
        if (stage === "G2A") await d.repo.upsertTracking([trackingRow(b, d.now, { status: MISSING, note: "nguon chua co keo" })]);
        await d.repo.logScans([{ match_id: b.match_id, stage, ok: false, note: "khong co keo" }]);
        continue;
      }
      const cur: PrevPoint = { handicap: c.handicap, oddsHome: c.oddsHome, oddsAway: c.oddsAway, homeProb: c.probs?.home ?? null };
      let prev: PrevPoint | null = null;
      if (stage === "G2B") {
        const s = await d.repo.oddsSnapshot(b.match_id, SNAPSHOT_STAGE.G2A, CONSENSUS);
        if (s) prev = { handicap: s.handicap === null ? null : Number(s.handicap), oddsHome: s.odds_home ?? null, oddsAway: s.odds_away ?? null, homeProb: s.odds_1x2?.home ?? null };
      }
      const mv = movement(prev, cur);
      const lam = lambdasOf(b);
      const cands = lam ? modelCandidates(lam.h, lam.a, marketInput(c)).sort((x, y) => y.edge - x.edge) : [];
      const best = cands[0] ?? null;

      await d.repo.upsertOddsSnapshots([{
        match_id: b.match_id, captured_at: d.now.toISOString(), stage: SNAPSHOT_STAGE[stage], bookmaker: CONSENSUS,
        handicap: c.handicap, odds_home: c.oddsHome, odds_away: c.oddsAway,
        overunder: c.overunder, odds_over: c.oddsOver, odds_under: c.oddsUnder,
        odds_1x2: c.probs ? { ...c.probs, odds: c.x12Odds, books: c.books, devig: true } : null, source: d.odds.name,
      }]);
      await d.repo.upsertTracking([trackingRow(b, d.now, {
        status: c.handicap !== null && c.overunder !== null && c.probs ? OK_STATUS : MISSING,
        c, edge: best?.edge ?? null, mv, cc: crossCheck(c), payload: {
          stage, books: c.books, consensus_probs: c.probs, model_source: b.xg_source ?? null, model_weight: DEFAULT_MODEL_WEIGHT,
          best_candidate: best, candidates: cands.map((x) => ({ market: x.market, selection: x.selection, line: x.line, odds: x.odds, edge: x.edge })),
          d_line: mv.dLine, d_home_prob: mv.dProb, towards: mv.towards, trap_upper: mv.upper, thresholds: THRESH_G2,
          note: "Khong co du lieu khoi luong cuoc; smart_money_signal chi dua tren dich chuyen keo. R5 dung hai moc cach ~1 gio (dac ta: 30 phut) va chua kiem tra bien dong luc luong.",
        },
      })]);
      if (mv.trapped) { try { await d.repo.recordError("E-04", b.match_id, stage, { dLine: mv.dLine }); } catch { /* bo qua */ } }
      await d.repo.logScans([{ match_id: b.match_id, stage, ok: true, note: `${c.books} nha cai` }]);
      report.tracked++;
    } catch (e) {
      if (e instanceof OutOfBudget) { report.stoppedEarly = e.message; break; }
      if (e instanceof ProviderError && (e.kind === "plan" || e.kind === "auth" || e.kind === "rate")) { report.stoppedEarly = e.message; break; }
      report.skipped.push({ match: label, reason: String(e) });
      try { await d.repo.recordError("E-13", b.match_id, stage, { message: String(e) }); } catch { /* bo qua */ }
    }
  }
  await flushUsage(d.repo, [d.odds], d.now);
  return report;
}

const r2 = (x: number | null | undefined): number | null => (x === null || x === undefined ? null : Math.round(x * 100) / 100);

function trackingRow(b: BaselineRow, now: Date, o: {
  status: string; note?: string; c?: ReturnType<typeof buildConsensus>; edge?: number | null;
  mv?: ReturnType<typeof movement>; cc?: string; payload?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    match_order: null, kickoff_time_gmt7: b.kickoff_time_gmt7, league_name: b.league_name, match_title: b.match_title, match_id: b.match_id,
    handicap_current: o.c?.handicap ?? null, overunder_current: o.c?.overunder ?? null,
    expected_edge_current: o.edge ?? null,
    // Gia hien thi tren the GD2, cap nhat moi lan quet: 1X2 thap phan chau Au, chap va tai/xiu kieu Hong Kong (giong GD1).
    odds_1x2_home_current: r2(o.c?.x12Odds?.home), odds_1x2_draw_current: r2(o.c?.x12Odds?.draw), odds_1x2_away_current: r2(o.c?.x12Odds?.away),
    odds_home_current: hongKong(o.c?.oddsHome ?? null), odds_away_current: hongKong(o.c?.oddsAway ?? null),
    odds_over_current: hongKong(o.c?.oddsOver ?? null), odds_under_current: hongKong(o.c?.oddsUnder ?? null),
    market_volume_trend: MISSING,   // API-Football khong tra khoi luong cuoc: khong dien thay
    smart_money_signal: o.mv?.smartMoney ?? MISSING, trap_odds_warning: o.mv?.trap ?? MISSING,
    data_status_tracking: o.status, tracking_updated_at: now.toISOString(),
    odds_cross_check_status: o.cc ?? MISSING, tracking_payload: o.payload ?? { note: o.note ?? null },
  };
}
