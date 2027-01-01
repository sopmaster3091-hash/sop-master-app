import type { ClubRef } from "../src/clubMatch.ts";
import type { FlagRow, AuditRow, BankrollRow, BaselineRow, ClubMeta, FixtureRow, LeagueCfg, LockinRow, MinuteRow, OddsSnapshotRow, ParlayLegRow, ParlayTicketRow, Repo, ScanStatusRow, StandingRow, TrackingRow, RoundRow } from "../src/repo.ts";

export class MemoryRepo implements Repo {
  h2h = new Map<string, { items: { date: string; home: string; away: string; score: string; competition: string | null }[]; source: string }>();
  async getH2H(k: string) { return this.h2h.get(k) ?? null; }
  async saveH2H(k: string, items: { date: string; home: string; away: string; score: string; competition: string | null }[], source: string) { this.h2h.set(k, { items, source }); }
  clubs: ClubRef[]; aliases: Record<string, string> = {};
  fixtures = new Map<string, FixtureRow>();
  baselines = new Map<string, Record<string, unknown>>();
  audits = new Map<string, Record<string, unknown>>();
  outcomes: Record<string, unknown>[] = [];
  scans: { match_id: string; stage: string; ok: boolean }[] = [];
  usage: Record<string, number> = {};
  pending: { alias: string; provider: string; league_code: string }[] = [];
  errors: { code: string }[] = [];
  constructor(clubs: ClubRef[]) { this.clubs = clubs; }
  async loadClubs() { return this.clubs; }
  async loadAliases() { return this.aliases; }
  async upsertFixtures(rows: FixtureRow[]) { for (const r of rows) this.fixtures.set(`${r.provider}:${r.provider_fixture_id}`, r); }
  rounds: RoundRow[] = [];
  async fixtureRounds(league: string, season: string) { return this.rounds.filter((r) => r.league_code === league && r.season === season); }
  async upsertRounds(rows: RoundRow[]) { this.rounds.push(...rows); }
  async finishedFixtures(league: string, season: string) {
    return [...this.fixtures.values()].filter((f) => f.league_code === league && f.season === season && f.status === "FT");
  }
  spots: { league_code: string; c1_spots: number; euro_spots: number }[] = [];
  cupWinners: { cup_code: string; winner_club_id: string; entry_tier: "C1" | "EURO" }[] = [];
  refreshCalls: string[] = []; refreshAvailable = false;
  async euroSpots() { return this.spots; }
  async euroCupWinners() { return this.cupWinners; }
  async refreshKnockoutTies(season: string) { this.refreshCalls.push(season); return this.refreshAvailable; }
  standings = new Map<string, Record<string, unknown>>();
  triggers = new Map<string, Record<string, unknown>>();
  async upsertStandings(table: string, rows: Record<string, unknown>[]) { for (const r of rows) this.standings.set(`${table}|${r.league_code}|${r.season}|${r.team_id}`, r); }
  async upsertStandingsTriggers(rows: Record<string, unknown>[]) { for (const r of rows) this.triggers.set(String(r.match_id), r); }
  async upsertBaseline(rows: Record<string, unknown>[]) { for (const r of rows) this.baselines.set(String(r.match_id), { ...(this.baselines.get(String(r.match_id)) ?? {}), ...r }); }
  async logScans(rows: { match_id: string; stage: string; ok: boolean }[]) {
    this.scans.push(...rows);
    for (const r of rows) { this.scanRows = this.scanRows.filter((x) => !(x.match_id === r.match_id && x.stage === r.stage)); this.scanRows.push({ match_id: r.match_id, stage: r.stage, ok: r.ok, done_at: this.clock.toISOString() }); }
  }
  clock = new Date();
  async baselinesSince(from: string, to: string): Promise<BaselineRow[]> {
    const a = new Date(from).getTime(), b = new Date(to).getTime();
    return [...this.baselines.values()].filter((r) => { const t = new Date(String(r.kickoff_time_gmt7)).getTime(); return t >= a && t <= b; }) as BaselineRow[];
  }
  flags = new Map<string, FlagRow>();
  async getFlag(f: string) { return this.flags.get(f) ?? null; }
  async setFlag(f: string, active: boolean, info: { reason?: string; by?: string }, now: Date) {
    this.flags.set(f, active ? { flag: f, active: true, reason: info.reason ?? null, set_at: now.toISOString(), cleared_at: null, cleared_by: null }
      : { ...(this.flags.get(f) ?? { flag: f, reason: null, set_at: null }), active: false, cleared_at: now.toISOString(), cleared_by: info.by ?? "tay" });
  }
  async recentVerifiedAudits(limit: number) { return ([...this.audits.values()] as unknown as AuditRow[]).filter((a) => a.audit_verified === true && a.ft_score_actual).slice(-limit).reverse(); }
  async baselinesByIds(ids: string[]) { return ids.map((i) => this.baselines.get(i)).filter(Boolean) as unknown as BaselineRow[]; }
  savedStandings = new Map<string, StandingRow[]>();     // tiêm tay cho test CT6, khóa "LEAGUE|season"; không có thì đọc từ bảng đã upsert
  leagueCfgs = new Map<string, LeagueCfg>();
  async standingsFor(league: string, season: string) {
    const manual = this.savedStandings.get(`${league}|${season}`);
    if (manual) return manual;
    const table = ["C1", "C2", "C3"].includes(league) ? "cup_league_phase" : "league_standings";
    return [...this.standings.entries()].filter(([k]) => k.startsWith(`${table}|${league}|${season}|`)).map(([, r]) => r as unknown as StandingRow);
  }
  async leagueConfig(league: string) { return this.leagueCfgs.get(league) ?? null; }
  async auditScore(id: string) { return (this.audits.get(id)?.ft_score_actual as string | undefined) ?? null; }
  async auditedMatchIds(ids: string[]) { return new Set(ids.filter((i) => this.audits.get(i)?.audit_verified === true)); }
  async upsertAudits(rows: Record<string, unknown>[]) { for (const r of rows) this.audits.set(String(r.match_id), { ...(this.audits.get(String(r.match_id)) ?? {}), ...r }); }
  async upsertOutcomes(rows: Record<string, unknown>[]) { this.outcomes.push(...rows); }
  async bumpUsage(provider: string, n: number) { this.usage[provider] = (this.usage[provider] ?? 0) + n; }
  async addPendingAliases(rows: { alias: string; provider: string; league_code: string }[]) { this.pending.push(...rows); }
  async recordError(code: string) { this.errors.push({ code }); }
  oddsRows: Record<string, unknown>[] = [];
  tracking = new Map<string, Record<string, unknown>>();
  scanRows: ScanStatusRow[] = [];
  async providerFixtures(league: string, season: string, from: string, to: string, provider = "apifootball") {
    const a = new Date(from).getTime(), b = new Date(to).getTime();
    return [...this.fixtures.values()].filter((f) => f.provider === provider && f.league_code === league && f.season === season && new Date(f.kickoff_utc).getTime() >= a && new Date(f.kickoff_utc).getTime() <= b);
  }
  async upsertOddsSnapshots(rows: Record<string, unknown>[]) {
    for (const r of rows) {
      const i = this.oddsRows.findIndex((x) => x.match_id === r.match_id && x.stage === r.stage && x.bookmaker === r.bookmaker);
      if (i >= 0) this.oddsRows[i] = r; else this.oddsRows.push(r);
    }
  }
  async oddsSnapshot(matchId: string, stage: string, bookmaker: string) {
    return (this.oddsRows.find((x) => x.match_id === matchId && x.stage === stage && x.bookmaker === bookmaker) as unknown as OddsSnapshotRow) ?? null;
  }
  async upsertTracking(rows: Record<string, unknown>[]) { for (const r of rows) this.tracking.set(String(r.match_id), r); }
  async scanStatus(ids: string[], stages: string[]) {
    return this.scanRows.filter((r) => ids.includes(r.match_id) && stages.includes(r.stage));
  }
  async usageToday(provider: string) { return this.usage[provider] ?? 0; }
  // ---- GD3 / GD4b ----
  lockins = new Map<string, LockinRow>();
  minutes: MinuteRow[] = [];
  tickets = new Map<string, ParlayTicketRow>();
  legsRows: ParlayLegRow[] = [];
  bankroll = new Map<string, BankrollRow>();
  clubMetaRows: ClubMeta[] = [];
  async trackingFor(ids: string[]) { return ids.map((i) => this.tracking.get(i)).filter(Boolean) as unknown as TrackingRow[]; }
  async lockinsFor(ids: string[]) { return ids.map((i) => this.lockins.get(i)).filter(Boolean) as LockinRow[]; }
  async upsertLockins(rows: Record<string, unknown>[]) { for (const r of rows) this.lockins.set(String(r.match_id), { ...(this.lockins.get(String(r.match_id)) ?? {}), ...r } as LockinRow); }
  async clubMeta() { return this.clubMetaRows; }
  async minutesSince(clubIds: string[], since: string) { return this.minutes.filter((m) => clubIds.includes(m.club_id) && m.match_date >= since); }
  async upsertMinutes(rows: Record<string, unknown>[]) {
    for (const r of rows as unknown as MinuteRow[]) {
      const i = this.minutes.findIndex((m) => m.match_ref === r.match_ref && m.player_id === r.player_id);
      if (i >= 0) this.minutes[i] = r; else this.minutes.push(r);
    }
  }
  async parlaysForDate(date: string) {
    const tickets = [...this.tickets.values()].filter((t) => t.ticket_date === date);
    return { tickets, legs: this.legsRows.filter((l) => tickets.some((t) => t.ticket_id === l.ticket_id)) };
  }
  async upsertParlays(tickets: Record<string, unknown>[], legs: Record<string, unknown>[]) {
    for (const t of tickets) this.tickets.set(String(t.ticket_id), { ...(this.tickets.get(String(t.ticket_id)) ?? {}), ...t } as ParlayTicketRow);
    for (const l of legs as unknown as ParlayLegRow[]) {
      const i = this.legsRows.findIndex((x) => x.ticket_id === l.ticket_id && x.match_id === l.match_id);
      if (i >= 0) this.legsRows[i] = l; else this.legsRows.push(l);
    }
  }
  async bankrollRange(from: string, to: string) { return [...this.bankroll.values()].filter((b) => b.bankroll_date >= from && b.bankroll_date <= to).sort((a, b) => a.bankroll_date.localeCompare(b.bankroll_date)); }
  async upsertBankroll(row: BankrollRow) { this.bankroll.set(row.bankroll_date, row); }
  async auditsFor(ids: string[]) { return ids.map((i) => this.audits.get(i)).filter(Boolean) as unknown as AuditRow[]; }
  async settledPnlForDate(d: string) {
    return [...this.audits.values()].filter((a) => String(a.match_id).startsWith(d + "_")).reduce((s, a) => s + Number((a as Record<string, unknown>).net_pnl_coin ?? 0), 0);
  }
  async recentSettledAudits(limit: number) {
    return ([...this.audits.values()] as unknown as AuditRow[]).filter((a) => a.net_pnl_coin !== null && a.net_pnl_coin !== undefined).slice(-limit).reverse();
  }
}

export const CLUBS: ClubRef[] = [
  ["arsenal", "Arsenal", ["EPL", "C1"]], ["chelsea", "Chelsea", ["EPL"]], ["liverpool", "Liverpool", ["EPL", "C1"]],
  ["brentford", "Brentford", ["EPL"]], ["everton", "Everton", ["EPL"]], ["fulham", "Fulham", ["EPL"]],
  ["manchester-united", "Manchester United", ["EPL", "C1"]], ["manchester-city", "Manchester City", ["EPL", "C1"]],
  ["brighton-hove-albion", "Brighton & Hove Albion", ["EPL", "C3"]], ["tottenham-hotspur", "Tottenham Hotspur", ["EPL"]],
  ["real-madrid", "Real Madrid", ["LALIGA", "C1"]], ["atletico-madrid", "Atletico Madrid", ["LALIGA", "C1"]],
  ["fc-cologne", "FC Cologne", ["BUNDESLIGA"]], ["bayern-munich", "Bayern Munich", ["BUNDESLIGA", "C1"]],
  ["borussia-m-gladbach", "Borussia M'gladbach", ["BUNDESLIGA"]], ["inter", "Inter", ["SERIE_A", "C1"]],
  ["lyon", "Lyon", ["LIGUE_1", "C2"]], ["marseille", "Marseille", ["LIGUE_1", "C2"]], ["fenerbahce", "Fenerbahçe", ["C1"]],
  ["psv-eindhoven", "PSV Eindhoven", ["C1"]], ["club-brugge", "Club Brugge", ["C1"]],
  ["deportivo-a-coruna", "Deportivo A Coruna", ["LALIGA"]], ["deportivo-alaves", "Deportivo Alaves", ["LALIGA"]],
  ["rennes", "Rennes", ["LIGUE_1", "C2"]], ["sporting-cp", "Sporting CP", ["C1"]],
].map(([club_id, club_name, competition_tags]) => ({ club_id, club_name, competition_tags }) as ClubRef);

const ATT: Record<string, number> = { Arsenal: 2.4, Chelsea: 1.8, Liverpool: 1.9, Brentford: 1.3, Everton: 0.9, Fulham: 1.2 };
const DEF: Record<string, number> = { Arsenal: 0.7, Chelsea: 1.0, Liverpool: 1.0, Brentford: 1.5, Everton: 1.8, Fulham: 1.4 };

/** Giai EPL thu nho: 6 doi, luot di luot ve, ban thang xac dinh (khong ngau nhien). */
export function epLeagueRaw(): { id: number; utcDate: string; status: string; homeTeam: { name: string }; awayTeam: { name: string }; score: { fullTime: { home: number | null; away: number | null } } }[] {
  const names = Object.keys(ATT);
  const out: ReturnType<typeof epLeagueRaw> = [];
  let id = 1000, day = 0;
  for (const h of names) for (const a of names) {
    if (h === a) continue;
    day++;
    const noiseH = (day % 3) - 1, noiseA = ((day + 1) % 3) - 1;
    const gh = Math.max(0, Math.round((ATT[h] * DEF[a]) / 1.4 + 0.2 + noiseH * 0.6));
    const ga = Math.max(0, Math.round((ATT[a] * DEF[h]) / 1.4 - 0.1 + noiseA * 0.6));
    const d = new Date(Date.UTC(2026, 8, 1) + day * 86400000 * 1.5); // moi tran cach 1.5 ngay tu 1/9
    out.push({ id: id++, utcDate: d.toISOString(), status: "FINISHED", homeTeam: { name: `${h} FC` }, awayTeam: { name: `${a} FC` }, score: { fullTime: { home: gh, away: ga } } });
  }
  return out;
}
