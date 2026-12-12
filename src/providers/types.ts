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

/** Kèo thô của một nhà cái, đã rút gọn về số. Không có dữ liệu thì mảng rỗng / thiếu khóa (không bịa). */
export interface BookOdds {
  name: string;
  x12?: { home: number; draw: number; away: number };
  ah: { line: number; home: number; away: number }[];   // line = chấp tính theo đội nhà (âm = nhà chấp)
  ou: { line: number; over: number; under: number }[];
}

export interface PlayerLine { id: string; name: string; pos: string | null; grid: string | null }
export interface LineupSide { teamName: string; formation: string | null; coach: string | null; starters: PlayerLine[]; subs: PlayerLine[] }
export interface MatchEvent { minute: number; type: "goal" | "card" | "subst"; detail: string; teamName: string; playerId: string | null; playerName: string | null }
export interface PlayerStat { id: string; name: string; teamName: string; minutes: number; rating: number | null; position: string | null; started: boolean | null; yellow: number; red: number; fouls: number | null }
export interface FixtureDetail {
  providerFixtureId: string; status: FixtureStatus; homeName: string; awayName: string;
  goalsHome: number | null; goalsAway: number | null;
  lineups: { home: LineupSide; away: LineupSide } | null;
  events: MatchEvent[] | null;
  players: PlayerStat[] | null;
  xg: { home: number | null; away: number | null } | null;
  stats: { foulsHome: number | null; foulsAway: number | null; cornersHome: number | null; cornersAway: number | null } | null;
  referee: string | null;
}

export interface H2HItem { date: string; home: string; away: string; score: string; competition: string | null }

export interface OddsProvider {
  /** Ma doi cua cac tran (API-Football), de tra lich su doi dau. Khong bat buoc. */
  teamIdsFor?(providerFixtureIds: string[]): Promise<Map<string, { home: number; away: number }>>;
  /** 5 tran doi dau gan nhat da ket thuc, moi nhat truoc. Khong bat buoc. */
  headToHead?(homeTeamId: number, awayTeamId: number, last?: number): Promise<H2HItem[]>;
  readonly name: ProviderName;
  /** Lịch một giải trong một ngày UTC (YYYY-MM-DD), dùng để tìm id trận ở nguồn kèo. */
  fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]>;
  /** Kèo trước trận của một trận theo id của nguồn. */
  oddsForFixture(providerFixtureId: string): Promise<BookOdds[]>;
  /** Kèo trước trận của MỌI trận một giải trong một ngày UTC, gom theo id trận của nguồn (1 lượt cho tối đa 10 trận mỗi trang). */
  oddsForLeagueDate(league: LeagueCode, season: string, dateUtc: string): Promise<Map<string, BookOdds[]>>;
  /** Chi tiết nhiều trận một lượt (tối đa 20): đội hình, sự kiện, thống kê, cầu thủ. */
  fixtureDetails(providerFixtureIds: string[]): Promise<FixtureDetail[]>;
  quota(): QuotaState;
}
