// GD4b: sáng hôm sau, hoàn tất sổ kiểm toán mỗi trận đã có 4a: xG thật, phút thi đấu (nuôi LFI/RQI), tất toán Tầng 1/2 và vé xiên,
// nguyên nhân thua (L-01, L-02, L-04; L-03 lỗi con người là thủ công), RCII, CLV, lợi suất 100 trận, vạch đỏ hiệu chỉnh (E-17).
// Quy ước đã chọn (đặc tả không định nghĩa chi tiết, cần duyệt):
//  - xg_variance = (xG thật hai đội) - (xG nền hai đội của GĐ1). Thiếu xG thật thì null.
//  - RCII dùng bàn thắng thay xG sau thẻ: (90 - phút)/90 x max(0, hiệu số bàn thua đội bị thẻ sau thẻ). Chỉ là xấp xỉ.
//  - CLV so với kèo chốt T-30 phút (không phải kèo đóng cửa thật, chưa có mốc quét T-3 phút).
//  - Tiền lãi/lỗ vé xiên chia đều cho các trận trong vé.
import { ClubMatcher } from "../clubMatch.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureDetail, FixtureProvider, OddsProvider } from "../providers/types.ts";
import type { BaselineRow, Repo, AuditRow } from "../repo.ts";
import { dateUtc, LFI_E07, rule_checkCalibrationRedline } from "../../engine/index.ts";
import { ApiBudget } from "./apiBudget.ts";
import { clubIdsFromMatchId, FixtureLocator, OutOfBudget } from "./fixtureLocator.ts";
import { lambdasOf } from "./tracking.ts";
import { recordResult } from "./h2h.ts";
import { actualsOf, settleSingles, settleTicket } from "./settlement.ts";
import { minuteRows } from "./minutes.ts";
import { E17_LOCK } from "../repo.ts";
import { TRAP_LABEL } from "./oddsAnalysis.ts";
import { pkey } from "./squad.ts";
import { flushUsage } from "./providers.ts";

export const RCII_L01 = 0.15;
export const G4B_AFTER_KICKOFF_MIN = 150;
export const G4B_GIVE_UP_HOURS = 30;
export const RETRY_G4B_MIN = 30;

export interface AuditDeps { repo: Repo; odds: OddsProvider & FixtureProvider; now: Date; season: string; dailyLimit?: number; reserve?: number }
export interface AuditReport { pending: number; finalized: number; incomplete: number; ticketsSettled: number; skipped: { match: string; reason: string }[]; stoppedEarly: string | null }

/** RCII của đội `team` theo mọi thẻ đỏ (thẻ đỏ thẳng hoặc vàng thứ hai); trả về giá trị lớn nhất. */
export function rciiOf(events: NonNullable<FixtureDetail["events"]>, team: string): number {
  const goals = events.filter((e) => e.type === "goal" && !/missed/i.test(e.detail));
  let best = 0;
  for (const c of events.filter((e) => e.type === "card" && e.teamName === team && /red|second yellow/i.test(e.detail))) {
    const after = goals.filter((g) => g.minute > c.minute);
    // Bàn phản lưới (Own Goal) do cầu thủ đội nào ghi thì tính cho đội kia; API ghi sự kiện ở đội được hưởng bàn nên không đảo.
    const against = after.filter((g) => g.teamName !== team).length, forTeam = after.filter((g) => g.teamName === team).length;
    best = Math.max(best, ((90 - Math.min(90, c.minute)) / 90) * Math.max(0, against - forTeam));
  }
  return best;
}

/** Đội được ủng hộ bởi một cược (null với Hòa, Tài/Xỉu). */
const backsOf = (p: { market: string; selection: string }): "home" | "away" | null =>
  p.market !== "1X2" && p.market !== "AH" ? null : p.selection === "HOME" ? "home" : p.selection === "AWAY" ? "away" : null;

/** Đội đã dẫn trước rồi không thắng (bị lật kèo). */
export function blewLead(events: NonNullable<FixtureDetail["events"]>, home: string, away: string, side: "home" | "away", ftH: number, ftA: number): boolean {
  const mine = side === "home" ? home : away;
  let a = 0, b = 0, led = false;
  for (const g of events.filter((e) => e.type === "goal").sort((x, y) => x.minute - y.minute)) { if (g.teamName === mine) a++; else b++; if (a > b) led = true; }
  const won = side === "home" ? ftH > ftA : ftA > ftH;
  return led && !won;
}

/** E-17: hai tran CO CUOC lien nhau theo gio bong lan (cung gio thi theo match_id) deu L-02. Tran thang/hoa keo cat chuoi.
 *  Chi xet cap co it nhat mot tran vua kiem toan o luot nay (`fresh`); sau khi mo khoa chi dem tran kiem toan lan dau sau moc mo. */
export function findL02Pair(rows: { match_id: string; kickoff: number; root: string | null; fresh: boolean }[]): [string, string] | null {
  const a = [...rows].sort((x, y) => x.kickoff - y.kickoff || x.match_id.localeCompare(y.match_id));
  for (let i = a.length - 1; i > 0; i--) {
    const p = a[i - 1], c = a[i];
    if ((p.fresh || c.fresh) && rule_checkCalibrationRedline([p.root ?? "", c.root ?? ""])) return [p.match_id, c.match_id];
  }
  return null;
}

async function checkRedline(d: AuditDeps, fresh: Set<string>): Promise<void> {
  if (fresh.size === 0) return;
  const e17 = await d.repo.getFlag(E17_LOCK);
  const clearedAt = e17 && !e17.active && e17.cleared_at ? new Date(e17.cleared_at).getTime() : null;
  const hasStake = (a: AuditRow) => { const t = (a.audit_payload as { total_stake?: number } | null)?.total_stake; return t === undefined ? a.net_pnl_coin !== null : Number(t) > 0; };
  const audits = (await d.repo.recentSettledAudits(100)).filter(hasStake).filter((a) => {
    const first = (a.audit_payload as { first_audit_at?: string } | null)?.first_audit_at ?? a.audit_timestamp;
    return clearedAt === null || (!!first && new Date(first).getTime() > clearedAt);
  });
  const since = new Date(d.now.getTime() - 60 * 86400000).toISOString().replace("Z", "+00:00");
  const ko = new Map((await d.repo.baselinesSince(since, d.now.toISOString().replace("Z", "+00:00"))).map((b) => [b.match_id, new Date(b.kickoff_time_gmt7).getTime()]));
  const pair = findL02Pair(audits.map((a) => ({ match_id: a.match_id, root: a.root_cause_category, fresh: fresh.has(a.match_id),
    kickoff: ko.get(a.match_id) ?? Date.parse(`${a.match_id.slice(0, 4)}-${a.match_id.slice(4, 6)}-${a.match_id.slice(6, 8)}T00:00:00Z`) })));
  if (!pair) return;
  const red = rule_checkCalibrationRedline(["L-02", "L-02"])!;
  try { await d.repo.recordError("E-17", pair[1], "G4B", { pair }); } catch { /* bo qua */ }
  // Dung that: GD3 doc co nay va ngung phat tin hieu cho den khi chay tay "mo-khoa-e17".
  if (!e17?.active) await d.repo.setFlag(E17_LOCK, true, { reason: red.label, details: { match_id: pair[1], pair } }, d.now);
  const [row] = await d.repo.auditsFor([pair[1]]);   // ghi lai ca dong: upsert thieu cot bat buoc se bi tu choi
  if (row) await d.repo.upsertAudits([{ ...row, model_calibration_action: "[VACH DO HIEU CHINH] dung he thong, chay backtest" }]);
}

export async function runAudit4b(d: AuditDeps): Promise<AuditReport> {
  const rep: AuditReport = { pending: 0, finalized: 0, incomplete: 0, ticketsSettled: 0, skipped: [], stoppedEarly: null };
  const iso = (m: number) => new Date(d.now.getTime() + m * 60000).toISOString().replace("Z", "+00:00");
  const baselines = await d.repo.baselinesSince(iso(-72 * 60), iso(-G4B_AFTER_KICKOFF_MIN));
  if (baselines.length === 0) return rep;
  const ids = baselines.map((b) => b.match_id);
  const audits = new Map((await d.repo.auditsFor(ids)).map((a) => [a.match_id, a]));
  const st = await d.repo.scanStatus(ids, ["G4B"]);
  const pending = baselines.filter((b) => audits.get(b.match_id)?.audit_verified === true && !st.some((s) => s.match_id === b.match_id && (s.ok === true ||
    (s.done_at !== null && d.now.getTime() - new Date(s.done_at).getTime() < RETRY_G4B_MIN * 60000))));
  rep.pending = pending.length;
  if (pending.length === 0) return rep;

  const budget = await ApiBudget.create(d.repo, d.odds, d.now, d.dailyLimit, d.reserve);
  const matcher = new ClubMatcher(await d.repo.loadClubs(), await d.repo.loadAliases());
  const loc = new FixtureLocator(d.repo, d.odds, matcher, d.season, budget);
  const fxOf = new Map<string, string>();
  try {
    for (const b of pending) { const fx = await loc.locate(b); if (fx) fxOf.set(b.match_id, fx.provider_fixture_id); else rep.skipped.push({ match: String(b.match_title), reason: "khong tim thay tran tren nguon du lieu" }); }
    if (fxOf.size === 0) { await flushUsage(d.repo, [d.odds], d.now); return rep; }
    if (budget.left() < Math.ceil(new Set(fxOf.values()).size / 20)) throw new OutOfBudget();
    const details = new Map((await d.odds.fixtureDetails([...new Set(fxOf.values())])).map((x) => [x.providerFixtureId, x]));
    const locks = new Map((await d.repo.lockinsFor(pending.map((b) => b.match_id))).map((l) => [l.match_id, l]));
    const recent = await d.repo.recentSettledAudits(100);

    const fresh = new Set<string>();
    for (const b of pending) {
      const det = details.get(fxOf.get(b.match_id) ?? "");
      if (!det) continue;
      // Tran co hiep phu: nguon nay khong co ty so 90 phut -> dung ty so GD4a da ghi.
      if (det.status === "FT" && (det.goalsHome === null || det.goalsAway === null)) {
        const m = /^(\d+)-(\d+)$/.exec((await d.repo.auditScore(b.match_id)) ?? "");
        if (m) { det.goalsHome = Number(m[1]); det.goalsAway = Number(m[2]); }
      }
      if (det.status !== "FT" || det.goalsHome === null || det.goalsAway === null) { rep.skipped.push({ match: String(b.match_title), reason: "tran chua ket thuc theo nguon" }); continue; }
      try { await recordResult(d.repo, b, det.goalsHome, det.goalsAway); } catch { /* H2H khong chan kiem toan */ }
      try { await finalize(b, det, audits.get(b.match_id), locks.get(b.match_id), recent, rep, d, fresh); }
      catch (e) {
        if (e instanceof ProviderError) throw e;
        rep.skipped.push({ match: String(b.match_title), reason: String(e) });
        try { await d.repo.recordError("E-13", b.match_id, "G4B", { message: String(e) }); } catch { /* bo qua */ }
      }
    }
    await checkRedline(d, fresh);
    rep.ticketsSettled = await settleTickets(d, baselines);
  } catch (e) {
    if (e instanceof OutOfBudget || e instanceof ProviderError) rep.stoppedEarly = (e as Error).message; else throw e;
  }
  await flushUsage(d.repo, [d.odds], d.now);
  return rep;
}

async function finalize(b: BaselineRow, det: FixtureDetail, prev: Record<string, unknown> | undefined, lock: Awaited<ReturnType<Repo["lockinsFor"]>>[number] | undefined,
  recent: Awaited<ReturnType<Repo["recentSettledAudits"]>>, rep: AuditReport, d: AuditDeps, fresh: Set<string>) {
  const ftH = det.goalsHome!, ftA = det.goalsAway!;
  const lam = lambdasOf(b);
  const xg = det.xg && det.xg.home !== null && det.xg.away !== null ? det.xg : null;
  const single = settleSingles(lock, ftH, ftA, actualsOf(prev?.audit_payload));
  const events = det.events ?? [];
  const cl = clubIdsFromMatchId(b.match_id, b.league_code)!;
  const matchDate = new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10);

  // ---- nhật ký phút thi đấu (nuôi LFI/RQI cho các trận sau; 4a đã ghi thì ghi đè cùng khóa match_ref + player_id) ----
  const minutes = minuteRows(b, det, lock, d.odds.name);
  if (minutes.length) await d.repo.upsertMinutes(minutes);

  // ---- nguyên nhân thua / thưởng ứng biến ----
  const net1 = (single.tier1 ?? 0) + (single.tier2 ?? 0);
  const hasBets = single.results.length > 0;
  // phan lai/lo xien da chia cho tran nay o lan chay truoc (neu co) khong duoc mat khi chay lai
  const shares = Number(prev?.tier3_result_pnl ?? 0) + Number(prev?.tier4_result_pnl ?? 0);
  let root: string | null = null, bonus: number | null = null, rcii: number | null = null;
  const notes: string[] = [];
  if (events.length) {
    const sides = single.results.map((r) => backsOf(r.pick)).filter((x): x is "home" | "away" => x !== null);
    const watch = sides.length ? [...new Set(sides)] : (["home", "away"] as const);
    rcii = Math.max(0, ...watch.map((s) => rciiOf(events, s === "home" ? det.homeName : det.awayName)));
    if (hasBets && net1 > 0 && rcii >= RCII_L01) { bonus = rcii; notes.push("[L-01 NEUTRALIZED] thang du bi the do som"); }
    if (hasBets && net1 < 0) {
      const lfiHome = Number(lock?.lfi_home_score ?? 0), lfiAway = Number(lock?.lfi_away_score ?? 0);
      const lost = single.results.filter((r) => r.pnl < 0);
      const fatigued = lost.some((r) => { const s = backsOf(r.pick); return (s === "home" && lfiHome > LFI_E07) || (s === "away" && lfiAway > LFI_E07); });
      const collapsed = lost.some((r) => { const s = backsOf(r.pick); return s !== null && blewLead(events, det.homeName, det.awayName, s, ftH, ftA); });
      root = rcii >= RCII_L01 ? "L-01" : fatigued || collapsed ? "L-04" : "L-02";
    }
  } else if (hasBets && net1 < 0) { root = "L-02"; notes.push("khong co su kien tran de phan loai chi tiet, mac dinh L-02"); }

  if (root === "L-02") {
    const t = (await d.repo.trackingFor([b.match_id]))[0];
    if (t?.trap_odds_warning === TRAP_LABEL) notes.push("[BAY ODDS]");
  }

  // ---- CLV so với kèo chốt T-30 phút ----
  const clos = await d.repo.oddsSnapshot(b.match_id, "T30M", "CONSENSUS");
  let clv: number | null = null;
  const closing: Record<string, unknown> = { stage: "T30M", note: "snapshot T-30 phut, khong phai keo dong cua that" };
  if (clos) {
    const p = single.results[0]?.pick;
    if (p) {
      let closeOdds: number | null = null;
      const o = clos.odds_1x2 as { odds?: { home: number; draw: number; away: number } } | null;
      if (p.market === "1X2" && o?.odds) closeOdds = o.odds[p.selection.toLowerCase() as "home" | "draw" | "away"] ?? null;
      if (p.market === "AH" && clos.handicap !== null && Number(clos.handicap) === p.line) closeOdds = p.selection === "HOME" ? clos.odds_home : clos.odds_away;
      if (p.market === "OU" && clos.overunder !== null && Number(clos.overunder) === p.line) closeOdds = p.selection === "OVER" ? clos.odds_over : clos.odds_under;
      if (closeOdds) { clv = (Number(p.odds) / Number(closeOdds) - 1) * 100; closing.odds = closeOdds; } else closing.note += "; dong keo da doi nen khong so sanh duoc";
    }
  }

  // ---- Lợi suất 100 trận (vạch đỏ E-17 xét sau vòng lặp, khi mọi trận của lượt này đã ghi xong) ----
  const settledPrev = recent.filter((a) => a.match_id !== b.match_id);
  const before = prev?.audit_payload as { g4b?: boolean; first_audit_at?: string } | null | undefined;
  const firstAuditAt = before?.first_audit_at ?? (before?.g4b ? String(prev?.audit_timestamp ?? d.now.toISOString()) : d.now.toISOString());
  if (hasBets && !before?.g4b) fresh.add(b.match_id);   // tran thu lai xG khong duoc tinh la tran moi
  const stakeOf = (a: { audit_payload: Record<string, unknown> | null }) => { const p = a.audit_payload as { total_stake?: number; parlay_stake?: number } | null; return Number(p?.total_stake ?? 0) + Number(p?.parlay_stake ?? 0); };
  const sumNet = settledPrev.reduce((s, a) => s + Number(a.net_pnl_coin ?? 0), 0) + (hasBets ? net1 : 0) + shares;
  const sumStake = settledPrev.reduce((s, a) => s + stakeOf(a), 0) + single.totalStake + Number((prev?.audit_payload as { parlay_stake?: number } | null)?.parlay_stake ?? 0);
  const yieldPct = sumStake > 0 ? (sumNet / sumStake) * 100 : null;

  const defensive = (det.players ?? []).filter((p) => p.yellow > 0 || p.red > 0 || (p.fouls ?? 0) >= 3).map((p) => ({
    player_id: pkey(p.id), name: p.name, club_id: p.teamName === det.homeName ? cl.home : cl.away, minutes: p.minutes,
    yellow_cards: p.yellow, red_cards: p.red, fouls: p.fouls, errors_leading_to_shot: null }));

  const early = (d.now.getTime() - new Date(b.kickoff_time_gmt7).getTime()) / 3600000 < G4B_GIVE_UP_HOURS;
  const incompleteXg = (xg === null || single.pending > 0) && early;
  if (single.pending > 0) notes.push(`${single.pending} keo goc/the chua co so lieu that${early ? ", thu lai" : ", bo qua khong tinh lai lo"}`);
  await d.repo.upsertAudits([{
    match_id: b.match_id, ft_score_actual: `${ftH}-${ftA}`, audit_timestamp: d.now.toISOString(),
    xg_home_actual: xg?.home ?? null, xg_away_actual: xg?.away ?? null,
    xg_variance: xg && lam ? xg.home! + xg.away! - (lam.h + lam.a) : null,
    inherited_home_starters: lock?.home_lineup_starters ?? null, inherited_home_subs: lock?.home_lineup_subs ?? null,
    inherited_away_starters: lock?.away_lineup_starters ?? null, inherited_away_subs: lock?.away_lineup_subs ?? null,
    ...(hasBets || shares !== 0 ? { net_pnl_coin: net1 + shares } : {}),
    ...(hasBets ? { tier1_result_pnl: single.tier1, tier2_result_pnl: single.tier2 } : {}),
    root_cause_category: root, rcii_index: rcii, managerial_adaptation_bonus: bonus,
    model_calibration_action: root ? "Khong" : null,
    defensive_errors_player_cards_actual: defensive, backtest_100matches_yield: yieldPct,
    roi_match: hasBets && single.totalStake > 0 ? (net1 / single.totalStake) * 100 : null, roi_unit: "pct",   // ROI %
    closing_odds: closing, clv_pct: clv,
    audit_payload: { ...((prev?.audit_payload as object | null) ?? {}), g4b: true, first_audit_at: firstAuditAt, total_stake: single.totalStake, results: single.results.map((r) => ({ tier: r.tier, result: r.result, pnl: r.pnl, code: `${r.pick.market}_${r.pick.selection}_${r.pick.line}` })),
      xg_note: xg ? null : "xG that khong co tu nguon", notes, referee: det.referee, stats: det.stats },
  }]);
  if (hasBets) await d.repo.upsertOutcomes(single.results.map((r) => ({
    match_id: b.match_id, market: r.pick.market, selection: `${r.pick.selection}${r.pick.line !== null ? "_" + r.pick.line : ""}`,
    model_prob: (r.pick as unknown as { p_model: number }).p_model, final_prob: (r.pick as unknown as { p_final: number }).p_final,
    market_prob: (r.pick as unknown as { p_market: number }).p_market, result: r.result, settled_at: d.now.toISOString() })));
  await d.repo.logScans([{ match_id: b.match_id, stage: "G4B", ok: !incompleteXg, note: incompleteXg ? "chua du so lieu that (xG/goc/the), thu lai" : xg ? undefined : "khong co xG that tu nguon" }]);
  if (incompleteXg) rep.incomplete++; else rep.finalized++;
}

/** Tất toán vé xiên LOCKED khi đã đủ tỷ số mọi chân; chia đều lãi/lỗ vào sổ kiểm toán từng trận. */
async function settleTickets(d: AuditDeps, baselines: BaselineRow[]): Promise<number> {
  let n = 0;
  for (const dc of [...new Set(baselines.map((b) => dateUtc(new Date(b.kickoff_time_gmt7))))]) {
    const day = `${dc.slice(0, 4)}-${dc.slice(4, 6)}-${dc.slice(6, 8)}`;
    const { tickets, legs } = await d.repo.parlaysForDate(day);
    const open = tickets.filter((t) => t.status === "LOCKED");
    if (open.length === 0) continue;
    const legIds = [...new Set(legs.filter((l) => open.some((t) => t.ticket_id === l.ticket_id)).map((l) => l.match_id))];
    const aud = new Map((await d.repo.auditsFor(legIds)).map((a) => [a.match_id, a]));
    const scores = new Map<string, { h: number; a: number; act: ReturnType<typeof actualsOf> }>();
    for (const [id, a] of aud) { const m = /^(\d+)-(\d+)$/.exec(String(a.ft_score_actual ?? "")); if (m) scores.set(id, { h: Number(m[1]), a: Number(m[2]), act: actualsOf(a.audit_payload) }); }
    for (const t of open) {
      const s = settleTicket(t, legs, scores);
      if (!s) continue;
      await d.repo.upsertParlays([{ ticket_id: t.ticket_id, ticket_date: t.ticket_date, tier: t.tier, legs: t.legs, status: "SETTLED", result_pnl: s.pnl }], []);
      const share = s.pnl / s.legResults.length, col = t.tier === 3 ? "tier3_result_pnl" : "tier4_result_pnl";
      for (const r of s.legResults) {
        const a = aud.get(r.match_id);
        const cur = Number((a?.[col] as number | null | undefined) ?? 0);
        const net = Number(a?.net_pnl_coin ?? 0);
        const pay = (a?.audit_payload ?? {}) as Record<string, unknown>;
        const audit_payload = { ...pay, parlay_stake: Number(pay.parlay_stake ?? 0) + Number(t.stake_coin ?? 0) / s.legResults.length };
        await d.repo.upsertAudits([{ match_id: r.match_id, [col]: cur + share, net_pnl_coin: net + share, audit_payload }]);
        if (a) { a[col] = cur + share; a.net_pnl_coin = net + share; a.audit_payload = audit_payload; }
      }
      n++;
    }
  }
  return n;
}
