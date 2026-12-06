// API-Football (api-sports.io). Gioi han goi Free: 100 luot/ngay, 10 luot/phut (theo trang huong dan cua ho).
// CHUA CHAY VOI KHOA THAT. Cau truc JSON viet theo tai lieu v3; kiem thu bang du lieu gia lap.
import type { FixtureProvider, FixtureStatus, LeagueCode, NormFixture, QuotaState } from "./types.ts";
import { ProviderError } from "./types.ts";

export const API_FOOTBALL_LEAGUE_ID: Record<LeagueCode, number> = {
  EPL: 39, LALIGA: 140, SERIE_A: 135, BUNDESLIGA: 78, LIGUE_1: 61, C1: 2, C2: 3, C3: 848,
};

const STATUS: Record<string, FixtureStatus> = {
  TBD: "NS", NS: "NS", "1H": "LIVE", HT: "LIVE", "2H": "LIVE", ET: "LIVE", BT: "LIVE", P: "LIVE", SUSP: "LIVE", INT: "LIVE", LIVE: "LIVE",
  FT: "FT", AET: "FT", PEN: "FT", PST: "PST", CANC: "CANC", ABD: "CANC", AWD: "FT", WO: "FT",
};

interface RawFixture {
  fixture: { id: number; date: string; status: { short: string } };
  league: { id: number; season: number };
  teams: { home: { name: string }; away: { name: string } };
  goals: { home: number | null; away: number | null };
}

export function leagueFromId(id: number): LeagueCode | null {
  const hit = (Object.entries(API_FOOTBALL_LEAGUE_ID) as [LeagueCode, number][]).find(([, v]) => v === id);
  return hit ? hit[0] : null;
}

export function normalizeApiFootball(raw: RawFixture, league: LeagueCode): NormFixture {
  return {
    provider: "apifootball",
    providerFixtureId: String(raw.fixture.id),
    leagueCode: league,
    season: String(raw.league.season),
    kickoffUtc: new Date(raw.fixture.date).toISOString(),
    status: STATUS[raw.fixture.status.short] ?? "NS",
    homeName: raw.teams.home.name,
    awayName: raw.teams.away.name,
    goalsHome: raw.goals.home,
    goalsAway: raw.goals.away,
  };
}

export class ApiFootball implements FixtureProvider {
  readonly name = "apifootball" as const;
  private state: QuotaState = { remaining: null, limit: null, used: 0 };
  private key: string;
  private fetchImpl: typeof fetch;
  private base: string;
  constructor(key: string, fetchImpl: typeof fetch = fetch, base = "https://v3.football.api-sports.io") {
    this.key = key;
    this.fetchImpl = fetchImpl;
    this.base = base;
  }

  covers(_league: LeagueCode): boolean { return true; } // goi Free cung co du giai, chi khac khoi luong
  quota(): QuotaState { return { ...this.state }; }

  private async get(path: string, params: Record<string, string>): Promise<{ response: unknown[]; errors: unknown }> {
    if (this.state.remaining !== null && this.state.remaining <= 0) throw new ProviderError("apifootball", "rate", "het han muc ngay");
    const url = `${this.base}${path}?${new URLSearchParams(params).toString()}`;
    const r = await this.fetchImpl(url, { headers: { "x-apisports-key": this.key } });
    this.state.used += 1;
    const rem = r.headers.get("x-ratelimit-requests-remaining");
    const lim = r.headers.get("x-ratelimit-requests-limit");
    if (rem !== null) this.state.remaining = Number(rem);
    if (lim !== null) this.state.limit = Number(lim);
    if (r.status === 429) throw new ProviderError("apifootball", "rate", "429");
    if (!r.ok) throw new ProviderError("apifootball", "http", String(r.status));
    const j = (await r.json()) as { response?: unknown[]; errors?: unknown };
    const errs = j.errors;
    const hasErr = Array.isArray(errs) ? errs.length > 0 : errs && typeof errs === "object" && Object.keys(errs as object).length > 0;
    if (hasErr) {
      const e = errs as Record<string, string>;
      if (e.plan) throw new ProviderError("apifootball", "plan", e.plan);
      if (e.token) throw new ProviderError("apifootball", "auth", e.token);
      if (e.requests || e.rateLimit) throw new ProviderError("apifootball", "rate", JSON.stringify(errs));
      throw new ProviderError("apifootball", "shape", JSON.stringify(errs));
    }
    return { response: j.response ?? [], errors: errs };
  }

  async fixturesForSeason(league: LeagueCode, season: string): Promise<NormFixture[]> {
    const { response } = await this.get("/fixtures", { league: String(API_FOOTBALL_LEAGUE_ID[league]), season });
    return (response as RawFixture[]).map((f) => normalizeApiFootball(f, league));
  }

  /** Doc nhanh: mua hien tai co truy cap duoc khong (1 luot). Loi `plan` nghia la goi Free chan mua nay. */
  async probeSeason(season: string): Promise<{ ok: boolean; reason?: string }> {
    try {
      const { response } = await this.get("/fixtures", { league: String(API_FOOTBALL_LEAGUE_ID.EPL), season, next: "1" });
      return response.length > 0 ? { ok: true } : { ok: false, reason: "results: 0" };
    } catch (e) {
      if (e instanceof ProviderError) return { ok: false, reason: `${e.kind}: ${e.message}` };
      throw e;
    }
  }
}
