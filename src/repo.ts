// Lop truy cap du lieu cho duong ong. Co ban Supabase (that) va ban bo nho (kiem thu).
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
  upsertAudits(rows: Record<string, unknown>[]): Promise<void>;
  upsertOutcomes(rows: Record<string, unknown>[]): Promise<void>;
  bumpUsage(provider: string, requests: number, usageDateUtc: string): Promise<void>;
  addPendingAliases(rows: { alias: string; provider: string; league_code: string }[]): Promise<void>;
  recordError(code: string, matchId: string | null, stage: string, details: unknown): Promise<void>;
}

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
    if (!r.ok) throw new Error(`supabase select ${table}: ${r.status}`);
    return (await r.json()) as T[];
  }
  private async upsert(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<void> {
    if (rows.length === 0) return;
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
    const q = new URLSearchParams({ select: "match_id,kickoff_time_gmt7,league_code,league_name,match_title,match_order,home_team,away_team,poisson_home_win_prob,poisson_draw_prob,poisson_away_win_prob" });
    q.append("kickoff_time_gmt7", `gte.${isoFrom}`);
    q.append("kickoff_time_gmt7", `lte.${isoTo}`);
    return this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/baseline_scans?${q.toString()}&limit=500`, { headers: this.h() }).then(async (r) => {
      if (!r.ok) throw new Error(`supabase baselinesSince: ${r.status}`);
      return (await r.json()) as BaselineRow[];
    });
  }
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
}
