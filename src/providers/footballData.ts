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
  matchday?: number | null;
  score: { fullTime: { home: number | null; away: number | null }; regularTime?: { home: number | null; away: number | null }; extraTime?: { home: number | null; away: number | null }; penalties?: { home: number | null; away: number | null }; duration?: string };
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
    ...(m.matchday ? { matchday: m.matchday } : {}),
    ...footballDataGoals(m),
  };
}

export class FootballData implements FixtureProvider {
  readonly name = "footballdata" as const;
  private state: QuotaState = { remaining: null, limit: null, used: 0 };
  private token: string;
  private fetchImpl: typeof fetch;
  private base: string;
  constructor(token: string, fetchImpl: typeof fetch = fetch.bind(globalThis), base = "https://api.football-data.org/v4") {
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

/** football-data: fullTime gom ca hiep phu; ti so 90 phut nam o regularTime khi duration la EXTRA_TIME / PENALTY_SHOOTOUT. */
function footballDataGoals(m: RawMatch): Pick<NormFixture, "goalsHome" | "goalsAway" | "extra"> {
  const ft = m.score?.fullTime, d = m.score?.duration;
  if (d === "EXTRA_TIME" || d === "PENALTY_SHOOTOUT") {
    const reg = m.score?.regularTime;
    // Luan luu: fullTime cua football-data gom ca ban thang luan luu, nen ti so het hiep phu = regularTime + extraTime.
    const pen = d === "PENALTY_SHOOTOUT", ex = m.score?.extraTime;
    const fin = (r: number | null | undefined, e: number | null | undefined, f: number | null | undefined) => (pen ? (r == null ? null : r + (e ?? 0)) : f ?? null);
    return { goalsHome: reg?.home ?? null, goalsAway: reg?.away ?? null, extra: { kind: pen ? "PEN" : "AET", finalHome: fin(reg?.home, ex?.home, ft?.home), finalAway: fin(reg?.away, ex?.away, ft?.away),
      ...(pen ? { penHome: m.score?.penalties?.home ?? null, penAway: m.score?.penalties?.away ?? null } : {}) } };
  }
  return { goalsHome: ft?.home ?? null, goalsAway: ft?.away ?? null };
}
