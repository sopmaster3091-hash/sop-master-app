// football-data.org v4. Goi Free: 12 giai (khong co C2, C3), 10 luot/phut. Yeu cau ghi nguon (muc 7.1 dieu khoan).
// Thuong mai: dieu khoan chung khong thay cam trong doan da doc, nhung nguon thu ba noi goi Free chi cho ca nhan.
import type { FixtureProvider, FixtureStatus, LeagueCode, NormFixture, QuotaState } from "./types.ts";
import { ProviderError } from "./types.ts";

export const FD_CODE: Partial<Record<LeagueCode, string>> = {
  EPL: "PL", LALIGA: "PD", SERIE_A: "SA", BUNDESLIGA: "BL1", LIGUE_1: "FL1", C1: "CL",
};
export const ATTRIBUTION = "Football data provided by the Football-Data.org API";

const STATUS: Record<string, FixtureStatus> = {
  SCHEDULED: "NS", TIMED: "NS", IN_PLAY: "LIVE", PAUSED: "LIVE", LIVE: "LIVE", EXTRA_TIME: "LIVE", PENALTY_SHOOTOUT: "LIVE",
  FINISHED: "FT", AWARDED: "FT", POSTPONED: "PST", SUSPENDED: "PST", CANCELLED: "CANC",
};

interface RawMatch {
  id: number; utcDate: string; status: string;
  homeTeam: { name: string; shortName?: string }; awayTeam: { name: string; shortName?: string };
  score: { fullTime: { home: number | null; away: number | null } };
}

export function normalizeFootballData(m: RawMatch, league: LeagueCode, season: string): NormFixture {
  return {
    provider: "footballdata",
    providerFixtureId: String(m.id),
    leagueCode: league,
    season,
    kickoffUtc: new Date(m.utcDate).toISOString(),
    status: STATUS[m.status] ?? "NS",
    homeName: m.homeTeam.name,
    awayName: m.awayTeam.name,
    goalsHome: m.score?.fullTime?.home ?? null,
    goalsAway: m.score?.fullTime?.away ?? null,
  };
}

export class FootballData implements FixtureProvider {
  readonly name = "footballdata" as const;
  private state: QuotaState = { remaining: null, limit: null, used: 0 };
  private token: string;
  private fetchImpl: typeof fetch;
  private base: string;
  constructor(token: string, fetchImpl: typeof fetch = fetch, base = "https://api.football-data.org/v4") {
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.base = base;
  }

  covers(league: LeagueCode): boolean { return FD_CODE[league] !== undefined; }
  quota(): QuotaState { return { ...this.state }; }

  async fixturesForSeason(league: LeagueCode, season: string): Promise<NormFixture[]> {
    const code = FD_CODE[league];
    if (!code) throw new ProviderError("footballdata", "plan", `${league} khong thuoc goi Free`);
    const r = await this.fetchImpl(`${this.base}/competitions/${code}/matches?season=${season}`, { headers: { "X-Auth-Token": this.token } });
    this.state.used += 1;
    const rem = r.headers.get("x-requests-available-minute");
    if (rem !== null) this.state.remaining = Number(rem);
    if (r.status === 429) throw new ProviderError("footballdata", "rate", "429 (10 luot/phut)");
    if (r.status === 403) throw new ProviderError("footballdata", "plan", "403: giai nay ngoai goi cua ban");
    if (r.status === 401) throw new ProviderError("footballdata", "auth", "401");
    if (!r.ok) throw new ProviderError("footballdata", "http", String(r.status));
    const j = (await r.json()) as { matches?: RawMatch[] };
    if (!Array.isArray(j.matches)) throw new ProviderError("footballdata", "shape", "thieu matches[]");
    return j.matches.map((m) => normalizeFootballData(m, league, season));
  }
}
