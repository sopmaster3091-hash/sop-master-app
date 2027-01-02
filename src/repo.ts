import type { AbsenceCoefs } from "../engine/rqi.ts";
// Lop truy cap du lieu cho duong ong. Co ban Supabase (that) va ban bo nho (kiem thu).
import { mergeXg, toBackupRow } from "./pipeline/backup.ts";
import type { H2HItem } from "./providers/types.ts";
import type { NormFixture } from "./providers/types.ts";
import type { ClubRef } from "./clubMatch.ts";
import { supabaseAuthHeaders } from "./keys.ts";

export interface FixtureRow {
  provider: string; provider_fixture_id: string; league_code: string; season: string; kickoff_utc: string; status: string;
  home_name: string; away_name: string; home_club_id: string | null; away_club_id: string | null;
  goals_home: number | null; goals_away: number | null;
  /** Chi co khi tran den hiep phu / luan luu: ti so cuoi cua nguon, de biet doi di tiep (tat toan van dung goals_home/away = 90 phut). */
  decided_in?: "AET" | "PEN"; et_goals_home?: number | null; et_goals_away?: number | null; pen_goals_home?: number | null; pen_goals_away?: number | null;
  /** Cup loai truc tiep: CLB di tiep (theo ti so tong hai luot / hiep phu / luan luu). null = chua xac dinh duoc (vd luan luu ma nguon khong co ti so). */
  advanced_club_id?: string | null;
}

export interface RoundRow { league_code: string; season: string; home_club_id: string; away_club_id: string; matchday: number }

export interface BaselineRow { match_id: string; kickoff_time_gmt7: string; league_code: string; home_team: string; away_team: string; [k: string]: unknown }

/** Mot nhiem ky HLV (bang coach_tenures). end_date null = dang cam quan. */
export interface CoachTenure { club_id: string; coach_key: string; coach_name: string; start_date: string; end_date: string | null }
export interface FlagRow { flag: string; active: boolean; reason: string | null; set_at: string | null; cleared_at: string | null; cleared_by: string | null }
export const E17_LOCK = "E17_LOCK";

export interface StandingRow { team_id: string; position: number | null; played: number | null; points: number | null; goal_diff: number | null; updated_at: string | null }
export interface LeagueCfg { league_code: string; team_count: number | null; direct_relegation: number | null; relegation_playoff: number | null; is_cup: boolean | null; league_phase_teams: number | null }

/** Mot dong bang team_xg_history. */
export interface XgRow { team: string; date: string; opponent: string; xg: number; xga: number; spXg: number | null; spXga: number | null }

/** Mot dong bang match_card_history (the/pham loi/trong tai tung tran, nguon FotMob). Cung dang voi FdMatch cua football-data. */
export interface CardRow { fotmob_match_id?: string; league: string; date: string; home: string; away: string; referee: string | null; hf: number | null; af: number | null; hy: number | null; ay: number | null; hr: number | null; ar: number | null }

export interface Repo {
  getAbsenceCoefs?(): Promise<AbsenceCoefs | null>;
  /** Dòng tiền moneyway (bảng moneyway_snapshots) của một trận: mốc T2H hiện tại và T3H trước đó. Tuỳ chọn: repo giả lập không cần có. */
  /** Thong ke phong cach tung tran (match_team_stats). */
  upsertMatchTeamStats?(rows: Record<string, unknown>[]): Promise<void>;
  moneywayFlow?(matchId: string): Promise<import("./pipeline/oddsAnalysis.ts").MoneyFlow | null>;
  /** The/pham loi/trong tai tung tran cho CCRI. Tuy chon: repo gia lap khong can co. */
  loadCardHistory?(sinceDate: string): Promise<CardRow[]>;
  upsertCardHistory?(rows: Record<string, unknown>[]): Promise<void>;
  /** xG 1 nam gan nhat. Tuy chon: repo gia lap khong can co. */
  loadXgHistory?(sinceDate: string): Promise<XgRow[]>;
  /** Ghi xG tung tran (upsert theo team+match_date). Tuy chon: repo gia lap khong can co. */
  upsertXgHistory?(rows: Record<string, unknown>[]): Promise<void>;
  loadClubs(): Promise<ClubRef[]>;
  loadCoachCareer?(): Promise<{ coach_a_key: string; coach_b_key: string; a_wins: number; draws: number; b_wins: number }[]>;
  loadAliases(): Promise<Record<string, string>>;
  upsertFixtures(rows: FixtureRow[]): Promise<void>;
  finishedFixtures(league: string, season: string): Promise<FixtureRow[]>;
  /** So vong dau (bang fixture_rounds). */
  fixtureRounds?(league: string, season: string): Promise<RoundRow[]>;
  upsertRounds?(rows: RoundRow[]): Promise<void>;
  upsertBaseline(rows: Record<string, unknown>[]): Promise<void>;
  /** Phong do 5 tran cho giao dien -> match_side_markets (chi cac cot form_*). Tuy chon: repo gia lap khong can co. */
  upsertSideForm?(rows: Record<string, unknown>[]): Promise<void>;
  /** match_id da co keo the trong match_side_markets. */
  loadCardFilled?(matchIds: string[]): Promise<string[]>;
  logScans(rows: { match_id: string; stage: string; ok: boolean; note?: string }[]): Promise<void>;
  baselinesSince(isoFrom: string, isoTo: string): Promise<BaselineRow[]>;
  auditedMatchIds(ids: string[]): Promise<Set<string>>;
  /** Ty so 90 phut GD4a da ghi. */
  auditScore(matchId: string): Promise<string | null>;
  // ---- GD4a: BXH / so do cup va Live Standings Trigger ----
  upsertStandings(table: "league_standings" | "cup_league_phase", rows: Record<string, unknown>[]): Promise<void>;
  upsertStandingsTriggers(rows: Record<string, unknown>[]): Promise<void>;
  // ---- Suat chau Au, nhanh loai truc tiep (migration 20261201001200 / 1300 / 1400) ----
  euroSpots(season: string): Promise<{ league_code: string; c1_spots: number; euro_spots: number }[]>;
  euroCupWinners(season: string): Promise<{ cup_code: string; winner_club_id: string; entry_tier: "C1" | "EURO" }[]>;
  /** Goi ham SQL refresh_cup_bracket / refresh_knockout_ties: ghep luot di/luot ve, gan CLB di tiep. false = ham chua co (chua chay SQL) -> dung cach tinh tai cho. */
  refreshKnockoutTies(season: string): Promise<boolean>;
  // ---- H2H theo cap CLB (bang h2h_pairs) ----
  loadCoachTenures?(): Promise<CoachTenure[]>;
  // ---- Co he thong (khoa E-17) va backtest ----
  getFlag(flag: string): Promise<FlagRow | null>;
  setFlag(flag: string, active: boolean, info: { reason?: string; details?: unknown; by?: string }, now: Date): Promise<void>;
  recentVerifiedAudits(limit: number): Promise<AuditRow[]>;
  baselinesByIds(ids: string[]): Promise<BaselineRow[]>;
  // ---- Cong thuc 6 (dong luc boi canh): bang xep hang va cau hinh giai ----
  /** Bang xep hang da luu (league_standings, hoac cup_league_phase voi C1/C2/C3). Rong = chua co du lieu. */
  standingsFor(league: string, season: string): Promise<StandingRow[]>;
  leagueConfig(league: string): Promise<LeagueCfg | null>;
  getH2H(pairKey: string): Promise<{ items: H2HItem[]; source: string; updated_at?: string | null } | null>;
  saveH2H(pairKey: string, items: H2HItem[], source: string): Promise<void>;
  upsertAudits(rows: Record<string, unknown>[]): Promise<void>;
  upsertOutcomes(rows: Record<string, unknown>[]): Promise<void>;
  bumpUsage(provider: string, requests: number, usageDateUtc: string): Promise<void>;
  addPendingAliases(rows: { alias: string; provider: string; league_code: string }[]): Promise<void>;
  recordError(code: string, matchId: string | null, stage: string, details: unknown): Promise<void>;
  // ---- GD2 ----
  providerFixtures(league: string, season: string, fromIso: string, toIso: string, provider?: string): Promise<FixtureRow[]>;
  upsertOddsSnapshots(rows: Record<string, unknown>[]): Promise<void>;
  oddsSnapshot(matchId: string, stage: string, bookmaker: string): Promise<OddsSnapshotRow | null>;
  upsertTracking(rows: Record<string, unknown>[]): Promise<void>;
  marketMoney?(matchId: string): Promise<{ cur: import("./pipeline/marketFlow.ts").MoneyPoint; first: import("./pipeline/marketFlow.ts").MoneyPoint | null } | null>;
  scanStatus(ids: string[], stages: string[]): Promise<ScanStatusRow[]>;
  usageToday(provider: string, usageDateUtc: string): Promise<number>;
  // ---- GD3 / GD4b ----
  trackingFor(ids: string[]): Promise<TrackingRow[]>;
  lockinsFor(ids: string[]): Promise<LockinRow[]>;
  upsertLockins(rows: Record<string, unknown>[]): Promise<void>;
  /** Bang gia ty so chinh xac (Tang 4). Tuy chon. */
  correctScoreFor?(ids: string[]): Promise<{ match_id: string; source: string; captured_at: string; scores: { score: string; odds: number }[] }[]>;
  clubMeta(): Promise<ClubMeta[]>;
  minutesSince(clubIds: string[], sinceDate: string): Promise<MinuteRow[]>;
  upsertMinutes(rows: Record<string, unknown>[]): Promise<void>;
  extraMinutesSince?(clubIds: string[], sinceDate: string): Promise<MinuteRow[]>;
  transfersOut?(clubIds: string[]): Promise<{ club_id: string; player_name: string; effective_date: string }[]>;
  unavailableSince?(clubIds: string[], sinceDate: string): Promise<UnavailableRow[]>;
  parlaysForDate(date: string): Promise<{ tickets: ParlayTicketRow[]; legs: ParlayLegRow[] }>;
  upsertParlays(tickets: Record<string, unknown>[], legs: Record<string, unknown>[]): Promise<void>;
  bankrollRange(fromDate: string, toDate: string): Promise<BankrollRow[]>;
  upsertBankroll(row: BankrollRow): Promise<void>;
  auditsFor(ids: string[]): Promise<AuditRow[]>;
  settledPnlForDate(dateCompact: string): Promise<number>;
  recentSettledAudits(limit: number): Promise<AuditRow[]>;
}

export interface TrackingRow { match_id: string; smart_money_signal: string | null; trap_odds_warning: string | null; tracking_payload: Record<string, unknown> | null }
export interface LockinRow { match_id: string; execution_status: string; official_lineup_check: boolean | null; [k: string]: unknown }
export interface ClubMeta { club_id: string; club_name: string; head_coach: string | null; coach_since: string | null; formation_start: string | null; style_note: string | null }
export interface MinuteRow {
  match_ref: string; match_date: string; club_id: string; player_id: string; player_name: string; minutes_played: number; competition_kind: string;
  is_starter: boolean | null; rating: number | null; pos: string | null; role: string | null; fouls: number | null; yellow_cards: number | null; red_cards: number | null; source: string; errors_leading_to_shot?: number | null;
}
export interface UnavailableRow { club_id: string; player_id: string; match_date: string; type: string | null }
export interface ParlayTicketRow { ticket_id: string; ticket_date: string; tier: number; legs: number; gross_odds: number | null; total_edge: number | null; stake_coin: number | null; status: string; locked_at: string | null; deadline_at: string | null; result_pnl: number | null }
export interface ParlayLegRow { ticket_id: string; match_id: string; market_code: string; odds: number; p_final: number; edge: number }
export interface BankrollRow { bankroll_date: string; starting_coin: number; pnl_settled: number; open_stakes: number; brake_level: number; weekly_brake: string }
export interface AuditRow { match_id: string; ft_score_actual: string | null; net_pnl_coin: number | null; root_cause_category: string | null; audit_timestamp: string | null; audit_payload: Record<string, unknown> | null; [k: string]: unknown }

export interface OddsSnapshotRow {
  match_id: string; stage: string; handicap: number | null; odds_home: number | null; odds_away: number | null;
  overunder: number | null; odds_over: number | null; odds_under: number | null; odds_1x2: { home?: number; draw?: number; away?: number } | null;
}
export interface ScanStatusRow { match_id: string; stage: string; ok: boolean | null; done_at: string | null }

export function toFixtureRow(f: NormFixture, homeId: string | null, awayId: string | null): FixtureRow {
  return {
    provider: f.provider, provider_fixture_id: f.providerFixtureId, league_code: f.leagueCode, season: f.season,
    kickoff_utc: f.kickoffUtc, status: f.status, home_name: f.homeName, away_name: f.awayName,
    home_club_id: homeId, away_club_id: awayId, goals_home: f.goalsHome, goals_away: f.goalsAway,
    ...(f.extra ? { decided_in: f.extra.kind, et_goals_home: f.extra.finalHome, et_goals_away: f.extra.finalAway, pen_goals_home: f.extra.penHome ?? null, pen_goals_away: f.extra.penAway ?? null } : {}),
  };
}

// ---------------- Supabase REST (dung khoa service_role, CHI o Worker) ----------------
export class SupabaseRepo implements Repo {
  private url: string;
  private serviceKey: string;
  private fetchImpl: typeof fetch;
  constructor(url: string, serviceKey: string, fetchImpl: typeof fetch = fetch.bind(globalThis)) {
    this.url = url;
    this.serviceKey = serviceKey;
    this.fetchImpl = fetchImpl;
  }
  private h(extra: Record<string, string> = {}) {
    return { ...supabaseAuthHeaders(this.serviceKey), "content-type": "application/json", ...extra };
  }
  private async select<T>(table: string, q: Record<string, string>): Promise<T[]> {
    const r = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/${table}?${new URLSearchParams(q).toString()}`, { headers: this.h() });
    if (!r.ok) {
      // Kem noi dung loi cua Supabase (khong chua khoa) de biet ro: permission denied, invalid key...
      const body = (await r.text().catch(() => "")).slice(0, 300);
      throw new Error(`supabase select ${table}: ${r.status} ${body}`);
    }
    return (await r.json()) as T[];
  }
  /** Doc het theo trang: Supabase chi tra toi da 1000 dong moi lan. */
  private async selectAll<T>(table: string, q: Record<string, string>): Promise<T[]> {
    const out: T[] = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await this.select<T>(table, { ...q, limit: "1000", offset: String(offset) });
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }
  unavailableSince(clubIds: string[], sinceDate: string) {
    if (!clubIds.length) return Promise.resolve([] as UnavailableRow[]);
    return this.selectAll<UnavailableRow>("player_unavailability", { select: "club_id,player_id,match_date,type", club_id: `in.(${clubIds.join(",")})`, match_date: `gte.${sinceDate}`, order: "match_id,club_id,player_id" });
  }
  upsertCoach(rows: Record<string, unknown>[]) { return this.upsert("coach_adaptation", rows, "match_id,club_id"); }
  upsertUnavailability(rows: Record<string, unknown>[]) { return this.upsert("player_unavailability", rows, "match_id,club_id,player_id"); }
  private async upsert(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<void> {
    if (rows.length === 0) return;
    // PostgREST bao PGRST102 neu cac dong trong mot lan gui co tap cot khac nhau (vd dong co keo mo cua, dong khong).
    // Gom theo tap cot, moi nhom gui mot lan: giu nguyen y nghia "chi cap nhat cac cot co mat", khong ghi de null.
    const groups = new Map<string, Record<string, unknown>[]>();
    for (const row of rows) {
      const k = Object.keys(row).sort().join(",");
      const g = groups.get(k);
      if (g) g.push(row); else groups.set(k, [row]);
    }
    if (groups.size > 1) {
      for (const g of groups.values()) await this.upsert(table, g, onConflict);
      return;
    }
    const r = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
      method: "POST", headers: this.h({ prefer: "resolution=merge-duplicates,return=minimal" }), body: JSON.stringify(rows),
    });
    if (!r.ok) throw new Error(`supabase upsert ${table}: ${r.status} ${await r.text()}`);
  }
  loadClubs() { return this.select<ClubRef>("clubs", { select: "club_id,club_name,competition_tags", limit: "500" }); }
  upsertCardHistory(rows: Record<string, unknown>[]) { return this.upsert("match_card_history", rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), "fotmob_match_id"); }
  async loadCardHistory(sinceDate: string): Promise<CardRow[]> {
    const out: CardRow[] = [], page = 1000;
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    for (let offset = 0; ; offset += page) {
      const rows = await this.select<Record<string, unknown>>("match_card_history", { select: "fotmob_match_id,league_code,match_date,home,away,referee,hf,af,hy,ay,hr,ar", match_date: `gte.${sinceDate}`, order: "match_date.desc,fotmob_match_id.asc", limit: String(page), offset: String(offset) });
      for (const r of rows) out.push({ fotmob_match_id: String(r.fotmob_match_id), league: String(r.league_code), date: String(r.match_date), home: String(r.home), away: String(r.away), referee: r.referee ? String(r.referee) : null, hf: n(r.hf), af: n(r.af), hy: n(r.hy), ay: n(r.ay), hr: n(r.hr), ar: n(r.ar) });
      if (rows.length < page) return out;
    }
  }
  upsertXgHistory(rows: Record<string, unknown>[]) { return this.upsert("team_xg_history", rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), "team,match_date"); }
  /** Ghep nguon chinh voi du phong theo tung tran (backup.ts). Loi doc du phong thi giu nguon chinh. */
  async loadXgHistory(sinceDate: string): Promise<XgRow[]> {
    const primary = await this.loadPrimaryXg(sinceDate);
    try {
      const rows: Record<string, unknown>[] = [];
      for (let offset = 0; ; offset += 1000) {
        const page = await this.select<Record<string, unknown>>("backup_xg", { select: "team,match_date,opponent,xg,xga,gf,ga", match_date: `gte.${sinceDate}`, order: "match_date.desc,team.asc", limit: "1000", offset: String(offset) });
        rows.push(...page);
        if (page.length < 1000) break;
      }
      return mergeXg(primary, rows.map(toBackupRow)).rows;
    } catch { return primary; }
  }
  async loadPrimaryXg(sinceDate: string): Promise<XgRow[]> {
    const out: XgRow[] = [], page = 1000;   // PostgREST tra toi da 1000 dong moi lan
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    for (let offset = 0; ; offset += page) {
      const rows = await this.select<Record<string, unknown>>("team_xg_history", { select: "team,match_date,opponent,xg,xga,sp_xg,sp_xga", match_date: `gte.${sinceDate}`, order: "match_date.desc,team.asc", limit: String(page), offset: String(offset) });
      for (const r of rows) out.push({ team: String(r.team), date: String(r.match_date), opponent: String(r.opponent), xg: Number(r.xg), xga: Number(r.xga), spXg: n(r.sp_xg), spXga: n(r.sp_xga) });
      if (rows.length < page) return out;
    }
  }
  async loadAliases() {
    const rows = await this.select<{ alias: string; club_id: string }>("team_aliases", { select: "alias,club_id", limit: "2000" });
    return Object.fromEntries(rows.map((r) => [r.alias, r.club_id]));
  }
  upsertFixtures(rows: FixtureRow[]) { return this.upsert("fixtures_cache", rows as unknown as Record<string, unknown>[], "provider,provider_fixture_id"); }
  finishedFixtures(league: string, season: string) {
    return this.select<FixtureRow>("fixtures_cache", { select: "*", league_code: `eq.${league}`, season: `eq.${season}`, status: "eq.FT", order: "kickoff_utc.desc", limit: "2000" });
  }
  fixtureRounds(league: string, season: string) { return this.selectAll<RoundRow>("fixture_rounds", { select: "*", league_code: `eq.${league}`, season: `eq.${season}`, order: "home_club_id,away_club_id" }); }
  upsertRounds(rows: RoundRow[]) { return this.upsert("fixture_rounds", rows as unknown as Record<string, unknown>[], "league_code,season,home_club_id,away_club_id"); }
  upsertBaseline(rows: Record<string, unknown>[]) { return this.upsert("baseline_scans", rows, "match_id"); }
  async loadCardFilled(matchIds: string[]) {
    if (!matchIds.length) return [];
    const rows = await this.select<{ match_id: string }>("match_side_markets", { select: "match_id", match_id: `in.(${matchIds.map((x) => `"${x}"`).join(",")})`, or: "(card_ou_line.not.is.null,card_handicap_line.not.is.null)" });
    return rows.map((r) => r.match_id);
  }
  upsertSideForm(rows: Record<string, unknown>[]) { return this.upsert("match_side_markets", rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), "match_id"); }
  logScans(rows: { match_id: string; stage: string; ok: boolean; note?: string }[]) {
    const t = new Date().toISOString();
    return this.upsert("scan_log", rows.map((r) => ({ ...r, done_at: t })), "match_id,stage");
  }
  async updateWeather(matchId: string, value: string) {
    const r = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/baseline_scans?match_id=eq.${encodeURIComponent(matchId)}`, { method: "PATCH", headers: this.h({ prefer: "return=minimal" }), body: JSON.stringify({ weather_pitch_condition: value }) });
    if (!r.ok) throw new Error(`supabase updateWeather: ${r.status}`);
  }
  baselinesSince(isoFrom: string, isoTo: string) {
    const q = new URLSearchParams({ select: "match_id,kickoff_time_gmt7,league_code,league_name,match_title,match_order,home_team,away_team,poisson_home_win_prob,poisson_draw_prob,poisson_away_win_prob,xg_source,xg_home_baseline,xg_away_baseline,handicap_opening,overunder_opening,odds_home_opening,odds_away_opening,odds_over_opening,odds_under_opening,odds_1x2_home_opening,odds_1x2_draw_opening,odds_1x2_away_opening,composite_card_risk_index,weather_pitch_condition,defensive_errors_stat,setpiece_xg_xga_stat,baseline_payload" });
    q.append("kickoff_time_gmt7", `gte.${isoFrom}`);
    q.append("kickoff_time_gmt7", `lte.${isoTo}`);
    return this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/baseline_scans?${q.toString()}&limit=500`, { headers: this.h() }).then(async (r) => {
      if (!r.ok) throw new Error(`supabase baselinesSince: ${r.status} ${(await r.text().catch(() => "")).slice(0, 300)}`);
      return (await r.json()) as BaselineRow[];
    });
  }
  async getH2H(pairKey: string) {
    const rows = await this.select<{ items: H2HItem[] | null; source: string | null; updated_at: string | null }>("h2h_pairs", { select: "items,source,updated_at", pair_key: `eq.${pairKey}` });
    return rows[0] ? { items: rows[0].items ?? [], source: rows[0].source ?? "", updated_at: rows[0].updated_at } : null;
  }
  saveH2H(pairKey: string, items: H2HItem[], source: string) { return this.upsert("h2h_pairs", [{ pair_key: pairKey, items, source, updated_at: new Date().toISOString() }], "pair_key"); }
  async auditedMatchIds(ids: string[]) {
    if (ids.length === 0) return new Set<string>();
    const rows = await this.select<{ match_id: string }>("closed_loop_audits", { select: "match_id", match_id: `in.(${ids.join(",")})`, audit_verified: "eq.true" });
    return new Set(rows.map((r) => r.match_id));
  }
  upsertStandings(table: "league_standings" | "cup_league_phase", rows: Record<string, unknown>[]) { return this.upsert(table, rows, "league_code,season,team_id"); }
  upsertStandingsTriggers(rows: Record<string, unknown>[]) { return this.upsert("live_standings_triggers", rows, "match_id"); }
  euroSpots(season: string) { return this.select<{ league_code: string; c1_spots: number; euro_spots: number }>("euro_spots", { select: "league_code,c1_spots,euro_spots", season: `eq.${season}` }); }
  euroCupWinners(season: string) { return this.select<{ cup_code: string; winner_club_id: string; entry_tier: "C1" | "EURO" }>("euro_cup_winners", { select: "cup_code,winner_club_id,entry_tier", season: `eq.${season}` }); }
  async refreshKnockoutTies(season: string) {
    // refresh_cup_bracket (1400) goi refresh_knockout_ties (1300) roi them bang league phase + vong dau; chua co thi dung ham 1300.
    for (const fn of ["refresh_cup_bracket", "refresh_knockout_ties"]) {
      const r = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, { method: "POST", headers: this.h(), body: JSON.stringify({ p_season: season }) });
      if (r.status === 404) continue;     // ham chua duoc tao
      if (!r.ok) throw new Error(`supabase rpc ${fn}: ${r.status} ${(await r.text()).slice(0, 300)}`);
      return true;
    }
    return false;
  }
  loadCoachCareer() { return this.select<{ coach_a_key: string; coach_b_key: string; a_wins: number; draws: number; b_wins: number }>("coach_h2h_career", { select: "coach_a_key,coach_b_key,a_wins,draws,b_wins", limit: "5000" }); }
  loadCoachTenures() { return this.select<CoachTenure>("coach_tenures", { select: "club_id,coach_key,coach_name,start_date,end_date", order: "start_date.asc", limit: "5000" }); }
  async getAbsenceCoefs(): Promise<AbsenceCoefs | null> {
    const rows = await this.select<{ coefs: AbsenceCoefs }>("coef_runs", { select: "coefs", applied: "eq.true", order: "decided_at.desc", limit: "1" });
    return rows[0]?.coefs ?? null;
  }
  async getFlag(flag: string) {
    const rows = await this.select<FlagRow>("system_flags", { select: "flag,active,reason,set_at,cleared_at,cleared_by", flag: `eq.${flag}` });
    return rows[0] ?? null;
  }
  async setFlag(flag: string, active: boolean, info: { reason?: string; details?: unknown; by?: string }, now: Date) {
    const t = now.toISOString();
    await this.upsert("system_flags", [active
      ? { flag, active: true, reason: info.reason ?? null, details: info.details ?? null, set_at: t, cleared_at: null, cleared_by: null }
      : { flag, active: false, cleared_at: t, cleared_by: info.by ?? "tay" }], "flag");
  }
  recentVerifiedAudits(limit: number) {
    return this.select<AuditRow>("closed_loop_audits", { select: "match_id,ft_score_actual,audit_timestamp", audit_verified: "eq.true", ft_score_actual: "not.is.null", order: "audit_timestamp.desc", limit: String(limit) });
  }
  baselinesByIds(ids: string[]) {
    return ids.length ? this.select<BaselineRow>("baseline_scans", { select: "match_id,kickoff_time_gmt7,league_code,home_team,away_team,poisson_home_win_prob,poisson_draw_prob,poisson_away_win_prob", match_id: `in.(${ids.join(",")})`, limit: "500" }) : Promise.resolve([]);
  }
  standingsFor(league: string, season: string) {
    const table = ["C1", "C2", "C3"].includes(league) ? "cup_league_phase" : "league_standings";
    return this.select<StandingRow>(table, { select: "team_id,position,played,points,goal_diff,updated_at", league_code: `eq.${league}`, season: `eq.${season}`, limit: "100" });
  }
  async leagueConfig(league: string) {
    const rows = await this.select<LeagueCfg>("league_config", { select: "league_code,team_count,direct_relegation,relegation_playoff,is_cup,league_phase_teams", league_code: `eq.${league}`, limit: "1" });
    return rows[0] ?? null;
  }
  async auditScore(matchId: string) {
    const rows = await this.select<{ ft_score_actual: string | null }>("closed_loop_audits", { select: "ft_score_actual", match_id: `eq.${matchId}`, audit_verified: "eq.true" });
    return rows[0]?.ft_score_actual ?? null;
  }
  upsertAudits(rows: Record<string, unknown>[]) { return this.upsert("closed_loop_audits", rows, "match_id"); }
  upsertOutcomes(rows: Record<string, unknown>[]) { return this.upsert("prediction_outcomes", rows, "match_id,market,selection"); }
  async bumpUsage(provider: string, requests: number, usageDateUtc: string) {
    if (requests <= 0) return;
    const cur = await this.select<{ requests: number }>("api_usage", { select: "requests", usage_date: `eq.${usageDateUtc}`, provider: `eq.${provider}` });
    await this.upsert("api_usage", [{ usage_date: usageDateUtc, provider, requests: (cur[0]?.requests ?? 0) + requests }], "usage_date,provider");
  }
  async addPendingAliases(rows: { alias: string; provider: string; league_code: string }[]) {
    await this.upsert("team_aliases_pending", rows.map((r) => ({ ...r, last_seen: new Date().toISOString() })), "alias,provider");
  }
  async recordError(code: string, matchId: string | null, stage: string, details: unknown) {
    const r = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/error_events`, {
      method: "POST", headers: this.h({ prefer: "return=minimal" }), body: JSON.stringify([{ error_code: code, match_id: matchId, stage, details }]),
    });
    if (!r.ok) throw new Error(`supabase error_events: ${r.status}`);
  }

  providerFixtures(league: string, season: string, fromIso: string, toIso: string, provider = "apifootball") {
    const q = new URLSearchParams({ select: "*", provider: `eq.${provider}`, league_code: `eq.${league}`, season: `eq.${season}`, limit: "500" });
    q.append("kickoff_utc", `gte.${fromIso}`);
    q.append("kickoff_utc", `lte.${toIso}`);
    return this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/fixtures_cache?${q.toString()}`, { headers: this.h() }).then(async (r) => {
      if (!r.ok) throw new Error(`supabase providerFixtures: ${r.status}`);
      return (await r.json()) as FixtureRow[];
    });
  }
  upsertOddsSnapshots(rows: Record<string, unknown>[]) { return this.upsert("odds_snapshots", rows, "match_id,stage,bookmaker"); }
  async oddsSnapshot(matchId: string, stage: string, bookmaker: string) {
    const rows = await this.select<OddsSnapshotRow>("odds_snapshots", { select: "match_id,stage,handicap,odds_home,odds_away,overunder,odds_over,odds_under,odds_1x2", match_id: `eq.${matchId}`, stage: `eq.${stage}`, bookmaker: `eq.${bookmaker}`, limit: "1" });
    return rows[0] ?? null;
  }
  upsertMatchTeamStats(rows: Record<string, unknown>[]) { return this.upsert("match_team_stats", rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), "fotmob_match_id"); }
  upsertMoneyway(rows: Record<string, unknown>[]) { return this.upsert("moneyway_snapshots", rows, "match_id,stage,source"); }
  /** Dòng tiền moneyway: mốc T2H (hiện tại) và T3H (trước đó). Chưa có bảng hoặc chưa có dữ liệu thì trả null, GĐ2 vẫn chạy bình thường. */
  async moneywayFlow(matchId: string) {
    const rows = await this.select<{ stage: string; source: string; total_matched: number | null; pct_home: number | null; pct_draw: number | null; pct_away: number | null }>(
      "moneyway_snapshots", { select: "stage,source,total_matched,pct_home,pct_draw,pct_away", match_id: `eq.${matchId}`, stage: "in.(T3H,T2H)", limit: "10" });
    const pt = (r?: (typeof rows)[number]) => (r && r.total_matched !== null && r.pct_home !== null && r.pct_away !== null
      ? { total: Number(r.total_matched), home: Number(r.pct_home), draw: Number(r.pct_draw ?? 0), away: Number(r.pct_away) } : null);
    const cur = rows.find((r) => r.stage === "T2H") ?? null, prev = rows.find((r) => r.stage === "T3H") ?? null;
    const c = pt(cur ?? undefined);
    return c ? { cur: c, prev: pt(prev ?? undefined), source: (cur ?? prev)!.source } : null;
  }
  async marketMoney(matchId: string) {
    const rows = await this.select<Record<string, any>>("moneyway_snapshots", { select: "stage,total_matched,pct_home,pct_draw,pct_away,total_ou,pct_over,pct_under", match_id: `eq.${matchId}`, limit: "10" });
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const pt = (r: any) => (r ? { total: n(r.total_matched), home: n(r.pct_home), draw: n(r.pct_draw), away: n(r.pct_away), totalOu: n(r.total_ou), over: n(r.pct_over), under: n(r.pct_under) } : null);
    const by = (s: string) => rows.find((r) => r.stage === s);
    const cur = pt(by("T2H") ?? by("T3H") ?? by("DAY"));
    return cur ? { cur, first: pt(by("G1")) } : null;
  }
  upsertTracking(rows: Record<string, unknown>[]) { return this.upsert("tracking_snapshots", rows, "match_id"); }
  async scanStatus(ids: string[], stages: string[]) {
    if (ids.length === 0) return [];
    return this.select<ScanStatusRow>("scan_log", { select: "match_id,stage,ok,done_at", match_id: `in.(${ids.join(",")})`, stage: `in.(${stages.join(",")})`, limit: "2000" });
  }
  async usageToday(provider: string, usageDateUtc: string) {
    const cur = await this.select<{ requests: number }>("api_usage", { select: "requests", usage_date: `eq.${usageDateUtc}`, provider: `eq.${provider}` });
    return cur[0]?.requests ?? 0;
  }

  trackingFor(ids: string[]) {
    return ids.length ? this.select<TrackingRow>("tracking_snapshots", { select: "match_id,smart_money_signal,trap_odds_warning,tracking_payload", match_id: `in.(${ids.join(",")})` }) : Promise.resolve([]);
  }
  lockinsFor(ids: string[]) {
    return ids.length ? this.select<LockinRow>("lockin_executions", { select: "*", match_id: `in.(${ids.join(",")})` }) : Promise.resolve([]);
  }
  upsertLockins(rows: Record<string, unknown>[]) { return this.upsert("lockin_executions", rows, "match_id"); }
  async correctScoreFor(ids: string[]) {
    if (!ids.length) return [];
    return await this.select<any>("correct_score_odds", { select: "match_id,source,captured_at,scores", match_id: `in.(${ids.map((i) => `"${i}"`).join(",")})` });
  }
  clubMeta() { return this.select<ClubMeta>("clubs", { select: "club_id,club_name,head_coach,coach_since,formation_start,style_note", limit: "500" }); }
  minutesSince(clubIds: string[], sinceDate: string) {
    if (!clubIds.length) return Promise.resolve([] as MinuteRow[]);
    return this.selectAll<MinuteRow>("player_minutes_log", { select: "*", club_id: `in.(${clubIds.join(",")})`, match_date: `gte.${sinceDate}`, order: "match_ref,player_id" });
  }
  extraMinutesSince(clubIds: string[], sinceDate: string) {
    if (!clubIds.length) return Promise.resolve([] as MinuteRow[]);
    return this.selectAll<MinuteRow>("player_extra_minutes", { select: "club_id,player_id,player_name,match_date,minutes_played,competition_kind", club_id: `in.(${clubIds.join(",")})`, match_date: `gte.${sinceDate}`, order: "fm_player_id,fm_match_id" });
  }
  transfersOut(clubIds: string[]) {
    if (!clubIds.length) return Promise.resolve([]);
    return this.selectAll<{ club_id: string; player_name: string; effective_date: string }>("player_transfers", { select: "club_id,player_name,effective_date", direction: "eq.out", club_id: `in.(${clubIds.join(",")})`, order: "fm_player_id,effective_date" });
  }
  upsertMinutes(rows: Record<string, unknown>[]) { return this.upsert("player_minutes_log", rows, "match_ref,player_id"); }
  async parlaysForDate(date: string) {
    const tickets = await this.select<ParlayTicketRow>("parlay_tickets", { select: "*", ticket_date: `eq.${date}` });
    const legs = tickets.length ? await this.select<ParlayLegRow>("parlay_legs", { select: "*", ticket_id: `in.(${tickets.map((t) => t.ticket_id).join(",")})` }) : [];
    return { tickets, legs };
  }
  async upsertParlays(tickets: Record<string, unknown>[], legs: Record<string, unknown>[]) {
    await this.upsert("parlay_tickets", tickets, "ticket_id");
    await this.upsert("parlay_legs", legs, "ticket_id,match_id");
  }
  bankrollRange(fromDate: string, toDate: string) {
    const q = new URLSearchParams({ select: "*", order: "bankroll_date.asc" });
    q.append("bankroll_date", `gte.${fromDate}`); q.append("bankroll_date", `lte.${toDate}`);
    return this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/bankroll_daily?${q.toString()}`, { headers: this.h() }).then(async (r) => {
      if (!r.ok) throw new Error(`supabase bankrollRange: ${r.status}`);
      return (await r.json()) as BankrollRow[];
    });
  }
  upsertBankroll(row: BankrollRow) { return this.upsert("bankroll_daily", [row as unknown as Record<string, unknown>], "bankroll_date"); }
  auditsFor(ids: string[]) {
    return ids.length ? this.select<AuditRow>("closed_loop_audits", { select: "*", match_id: `in.(${ids.join(",")})` }) : Promise.resolve([]);
  }
  async settledPnlForDate(dateCompact: string) {
    const rows = await this.select<{ net_pnl_coin: number | null }>("closed_loop_audits", { select: "net_pnl_coin", match_id: `like.${dateCompact}_*`, net_pnl_coin: "not.is.null" });
    return rows.reduce((s, r) => s + Number(r.net_pnl_coin ?? 0), 0);
  }
  recentSettledAudits(limit: number) {
    return this.select<AuditRow>("closed_loop_audits", { select: "match_id,ft_score_actual,net_pnl_coin,root_cause_category,audit_timestamp,audit_payload,tier1_result_pnl,tier2_result_pnl", net_pnl_coin: "not.is.null", order: "audit_timestamp.desc", limit: String(limit) });
  }
}
