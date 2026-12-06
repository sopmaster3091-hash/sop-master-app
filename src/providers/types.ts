// Dinh dang chuan hoa, doc lap voi nha cung cap du lieu.
export type LeagueCode = "EPL" | "LALIGA" | "SERIE_A" | "BUNDESLIGA" | "LIGUE_1" | "C1" | "C2" | "C3";
export type FixtureStatus = "NS" | "LIVE" | "FT" | "PST" | "CANC";
export type ProviderName = "apifootball" | "footballdata";

export interface NormFixture {
  provider: ProviderName;
  providerFixtureId: string;
  leagueCode: LeagueCode;
  season: string;               // nam bat dau mua, vd "2026"
  kickoffUtc: string;           // ISO UTC
  status: FixtureStatus;
  homeName: string;
  awayName: string;
  goalsHome: number | null;
  goalsAway: number | null;
}

export interface QuotaState { remaining: number | null; limit: number | null; used: number }

export interface FixtureProvider {
  readonly name: ProviderName;
  /** Giai ma provider nay phu duoc. */
  covers(league: LeagueCode): boolean;
  /** Toan bo tran cua mot giai trong mua (lich + ket qua). */
  fixturesForSeason(league: LeagueCode, season: string): Promise<NormFixture[]>;
  quota(): QuotaState;
}

export class ProviderError extends Error {
  provider: ProviderName;
  kind: "plan" | "auth" | "rate" | "http" | "shape";
  constructor(provider: ProviderName, kind: "plan" | "auth" | "rate" | "http" | "shape", message: string) {
    super(`[${provider}] ${kind}: ${message}`);
    this.provider = provider;
    this.kind = kind;
  }
}
