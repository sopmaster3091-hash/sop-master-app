import type { ClubRef } from "../src/clubMatch.ts";
import type { BaselineRow, FixtureRow, Repo } from "../src/repo.ts";

export class MemoryRepo implements Repo {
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
  async finishedFixtures(league: string, season: string) {
    return [...this.fixtures.values()].filter((f) => f.league_code === league && f.season === season && f.status === "FT");
  }
  async upsertBaseline(rows: Record<string, unknown>[]) { for (const r of rows) this.baselines.set(String(r.match_id), { ...(this.baselines.get(String(r.match_id)) ?? {}), ...r }); }
  async logScans(rows: { match_id: string; stage: string; ok: boolean }[]) { this.scans.push(...rows); }
  async baselinesSince(from: string, to: string): Promise<BaselineRow[]> {
    const a = new Date(from).getTime(), b = new Date(to).getTime();
    return [...this.baselines.values()].filter((r) => { const t = new Date(String(r.kickoff_time_gmt7)).getTime(); return t >= a && t <= b; }) as BaselineRow[];
  }
  async auditedMatchIds(ids: string[]) { return new Set(ids.filter((i) => this.audits.get(i)?.audit_verified === true)); }
  async upsertAudits(rows: Record<string, unknown>[]) { for (const r of rows) this.audits.set(String(r.match_id), r); }
  async upsertOutcomes(rows: Record<string, unknown>[]) { this.outcomes.push(...rows); }
  async bumpUsage(provider: string, n: number) { this.usage[provider] = (this.usage[provider] ?? 0) + n; }
  async addPendingAliases(rows: { alias: string; provider: string; league_code: string }[]) { this.pending.push(...rows); }
  async recordError(code: string) { this.errors.push({ code }); }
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
