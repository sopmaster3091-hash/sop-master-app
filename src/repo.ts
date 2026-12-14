// Lop truy cap du lieu cho duong ong. Co ban Supabase (that) va ban bo nho (kiem thu).
import type { H2HItem } from "./providers/types.ts";
import type { NormFixture } from "./providers/types.ts";
import type { ClubRef } from "./clubMatch.ts";
import { supabaseAuthHeaders } from "./keys.ts";

export interface FixtureRow {
  provider: string; provider_fixture_id: string; league_code: string; season: string; kickoff_utc: string; status: string;
  home_name: string; away_name: string; home_club_id: string | null; away_club_id: string | null;
  goals_home: number | null; goals_away: number | null;
}

export interface BaselineRow { match_id: string; kickoff_time_gmt7: string; league_code: string; home_team: string; away_team: string; [k: string]: unknown }

export interface Repo {
  loadClubs(): Promise<ClubRef[]>;
  loadAliases(): Promise<Record<string, string>>;
  upsertFixtures(rows: FixtureRow[]): Promise<void>;
  finishedFixtures(league: string, season: string): Promise<FixtureRow[]>;
  upsertBaseline(rows: Record<string, unknown>[]): Promise<void>;
  logScans(rows: { match_id: string; stage: string; ok: boolean; note?: string }[]): Promise<void>;
  baselinesSince(isoFrom: string, isoTo: string): Promise<BaselineRow[]>;
  auditedMatchIds(ids: string[]): Promise<Set<string>>;
  // ---- H2H theo cap CLB (bang h2h_pairs) ----
  getH2H(pairKey: string): Promise<{ items: H2HItem[]; source: string } | null>;
  saveH2H(pairKey: string, items: H2HItem[], source: string): Promise<void>;
  upsertAudits(rows: Record<string, unknown>[]): Promise<void>;
  upsertOutcomes(rows: Record<string, unknown>[]): Promise<void>;
  bumpUsage(provider: string, requests: number, usageDateUtc: string): Promise<void>;
  addPendingAliases(rows: { alias: string; provider: string; league_code: string }[]): Promise<void>;
  recordError(code: string, matchId: string | null, stage: string, details: unknown): Promise<void>;
  // ---- GD2 ----
  apiFootballFixtures(league: string, season: string, fromIso: string, toIso: string, provider?: string): Promise<FixtureRow[]>;
  upsertOddsSnapshots(rows: Record<string, unknown>[]): Promise<void>;
  oddsSnapshot(matchId: string, stage: string, bookmaker: string): Promise<OddsSnapshotRow | null>;
  upsertTracking(rows: Record<string, unknown>[]): Promise<void>;
  scanStatus(ids: string[], stages: string[]): Promise<ScanStatusRow[]>;
  usageToday(provider: string, usageDateUtc: string): Promise<number>;
  // ---- GD3 / GD4b ----
  trackingFor(ids: string[]): Promise<TrackingRow[]>;
  lockinsFor(ids: string[]): Promise<LockinRow[]>;
  upsertLockins(rows: Record<string, unknown>[]): Promise<void>;
  clubMeta(): Promise<ClubMeta[]>;
  minutesSince(clubIds: string[], sinceDate: string): Promise<MinuteRow[]>;
  upsertMinutes(rows: Record<string, unknown>[]): Promise<void>;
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
  is_starter: boolean | null; rating: number | null; pos: string | null; role: string | null; fouls: number | null; yellow_cards: number | null; red_cards: number | null; source: string;
}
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
  };
}

// ---------------- Supabase REST (dung khoa service_role, CHI o Worker) ----------------
export class SupabaseRepo implements Repo {
  private url: string;
  private serviceKey: string;
  private fetchImpl: typeof fetch;
  constructor(url: string, serviceKey: string, fetchImpl: typeof fetch = fetch) {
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
  async loadAliases() {
    const rows = await this.select<{ alias: string; club_id: string }>("team_aliases", { select: "alias,club_id", limit: "2000" });
    return Object.fromEntries(rows.map((r) => [r.alias, r.club_id]));
  }
  upsertFixtures(rows: FixtureRow[]) { return this.upsert("fixtures_cache", rows as unknown as Record<string, unknown>[], "provider,provider_fixture_id"); }
  finishedFixtures(league: string, season: string) {
    return this.select<FixtureRow>("fixtures_cache", { select: "*", league_code: `eq.${league}`, season: `eq.${season}`, status: "eq.FT", order: "kickoff_utc.desc", limit: "2000" });
  }
  upsertBaseline(rows: Record<string, unknown>[]) { return this.upsert("baseline_scans", rows, "match_id"); }
  logScans(rows: { match_id: string; stage: string; ok: boolean; note?: string }[]) {
    const t = new Date().toISOString();
    return this.upsert("scan_log", rows.map((r) => ({ ...r, done_at: t })), "match_id,stage");
  }
  baselinesSince(isoFrom: string, isoTo: string) {
    const q = new URLSearchParams({ select: "match_id,kickoff_time_gmt7,league_code,league_name,match_title,match_order,home_team,away_team,poisson_home_win_prob,poisson_draw_prob,poisson_away_win_prob,xg_source,xg_home_baseline,xg_away_baseline" });
    q.append("kickoff_time_gmt7", `gte.${isoFrom}`);
    q.append("kickoff_time_gmt7", `lte.${isoTo}`);
    return this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/baseline_scans?${q.toString()}&limit=500`, { headers: this.h() }).then(async (r) => {
      if (!r.ok) throw new Error(`supabase baselinesSince: ${r.status} ${(await r.text().catch(() => "")).slice(0, 300)}`);
      return (await r.json()) as BaselineRow[];
    });
  }
  async getH2H(pairKey: string) {
    const rows = await this.select<{ items: H2HItem[] | null; source: string | null }>("h2h_pairs", { select: "items,source", pair_key: `eq.${pairKey}` });
    return rows[0] ? { items: rows[0].items ?? [], source: rows[0].source ?? "" } : null;
  }
  saveH2H(pairKey: string, items: H2HItem[], source: string) { return this.upsert("h2h_pairs", [{ pair_key: pairKey, items, source, updated_at: new Date().toISOString() }], "pair_key"); }
  async auditedMatchIds(ids: string[]) {
    if (ids.length === 0) return new Set<string>();
    const rows = await this.select<{ match_id: string }>("closed_loop_audits", { select: "match_id", match_id: `in.(${ids.join(",")})`, audit_verified: "eq.true" });
    return new Set(rows.map((r) => r.match_id));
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

  apiFootballFixtures(league: string, season: string, fromIso: string, toIso: string, provider = "apifootball") {
    const q = new URLSearchParams({ select: "*", provider: `eq.${provider}`, league_code: `eq.${league}`, season: `eq.${season}`, limit: "500" });
    q.append("kickoff_utc", `gte.${fromIso}`);
    q.append("kickoff_utc", `lte.${toIso}`);
    return this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/fixtures_cache?${q.toString()}`, { headers: this.h() }).then(async (r) => {
      if (!r.ok) throw new Error(`supabase apiFootballFixtures: ${r.status}`);
      return (await r.json()) as FixtureRow[];
    });
  }
  upsertOddsSnapshots(rows: Record<string, unknown>[]) { return this.upsert("odds_snapshots", rows, "match_id,stage,bookmaker"); }
  async oddsSnapshot(matchId: string, stage: string, bookmaker: string) {
    const rows = await this.select<OddsSnapshotRow>("odds_snapshots", { select: "match_id,stage,handicap,odds_home,odds_away,overunder,odds_over,odds_under,odds_1x2", match_id: `eq.${matchId}`, stage: `eq.${stage}`, bookmaker: `eq.${bookmaker}`, limit: "1" });
    return rows[0] ?? null;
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
  clubMeta() { return this.select<ClubMeta>("clubs", { select: "club_id,club_name,head_coach,coach_since,formation_start,style_note", limit: "500" }); }
  minutesSince(clubIds: string[], sinceDate: string) {
    if (!clubIds.length) return Promise.resolve([] as MinuteRow[]);
    return this.select<MinuteRow>("player_minutes_log", { select: "*", club_id: `in.(${clubIds.join(",")})`, match_date: `gte.${sinceDate}`, limit: "5000" });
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
    return this.select<AuditRow>("closed_loop_audits", { select: "match_id,ft_score_actual,net_pnl_coin,root_cause_category,audit_timestamp,audit_payload", net_pnl_coin: "not.is.null", order: "audit_timestamp.desc", limit: String(limit) });
  }
}
