// SportAPI (sportapi.ai): lich, ket qua, doi hinh + phut thi dau SAU tran, su kien, lich su doi dau.
// KHONG co ke nha cai va KHONG co xG (theo trang gioi thieu cua ho). Goi mien phi: 1.000 luot/ngay, 7.000 luot/thang.
// Dinh dang tra ve lay theo tai lieu https://sportapi.ai/docs (xem cac vi du trong test/sportApi.test.ts).
import { ProviderError } from "./types.ts";
import { canonPlayerId } from "./playerKey.ts";
import type { BookOdds, FixtureDetail, FixtureProvider, FixtureStatus, H2HItem, LeagueCode, LineupSide, MatchEvent, NormFixture, OddsProvider, PlayerStat, QuotaState } from "./types.ts";

interface RawEvent { event_type: string; team_side: "home" | "away"; player_name: string | null; minute: string | number | null; extra_info: string | null }
export interface RawFixture {
  id: number; home_id: number; away_id: number; kickoff_utc: string; home_score: number | null; away_score: number | null;
  status: string; league_name: string; league_geo?: string | null; home_team: string; away_team: string;
  home_coach?: string | null; away_coach?: string | null; events?: RawEvent[];
}
interface RawPlayer { name: string; position: string | null; shirt: number | null; mins_played: number | null }
interface RawLineups { available: boolean; data?: { home: { starters: RawPlayer[]; subs: RawPlayer[] }; away: { starters: RawPlayer[]; subs: RawPlayer[] } } }
interface RawH2H { date: string; home_score: number | null; away_score: number | null; status: string; home_team: string; away_team: string; league_name?: string | null }

/** Nhan dien giai theo ten + quoc gia cua SportAPI. Sua o day neu ten giai cua ho khac. Giai nhieu nuoc trung ten (Serie A cua Brazil...) bi loai bang ma quoc gia. */
export const LEAGUE_RULES: Record<LeagueCode, { name: RegExp; geo?: string }> = {
  EPL: { name: /^premier league$/i, geo: "GB-ENG" },
  LALIGA: { name: /^(spanish )?la ?liga$|^primera division$/i, geo: "ES" },
  SERIE_A: { name: /^(italian )?serie a$/i, geo: "IT" },
  BUNDESLIGA: { name: /^(german )?bundesliga$/i, geo: "DE" },
  LIGUE_1: { name: /^(french )?ligue 1$/i, geo: "FR" },
  C1: { name: /^uefa champions league$/i },
  C2: { name: /^uefa europa league$/i },
  C3: { name: /^uefa (europa )?conference league$/i },
};
export function isLeague(code: LeagueCode, f: Pick<RawFixture, "league_name" | "league_geo">): boolean {
  const r = LEAGUE_RULES[code];
  if (!r.name.test(String(f.league_name ?? "").trim())) return false;
  return !r.geo || !f.league_geo || f.league_geo === r.geo;
}

export function statusOf(s: string): FixtureStatus {
  if (s === "FT" || s === "AET" || s === "PENS") return "FT";
  if (s === "LIVE") return "LIVE";
  if (s === "Postponed" || s === "Suspended") return "PST";
  if (s === "Cancelled") return "CANC";
  return "NS";
}

/** SportAPI chi tra mot ty so: tran co hiep phu/luan luu thi khong biet ty so 90 phut -> null. */
const ft90 = (status: string, goals: number | null): number | null => status === "AET" || status === "PENS" ? null : goals;

export function toNorm(f: RawFixture, league: LeagueCode, season: string): NormFixture {
  return { provider: "sportapi", providerFixtureId: String(f.id), leagueCode: league, season, kickoffUtc: f.kickoff_utc, status: statusOf(f.status),
    homeName: f.home_team, awayName: f.away_team, goalsHome: ft90(f.status, f.home_score), goalsAway: ft90(f.status, f.away_score),
    // Hiep phu / luan luu: giu ti so cuoi trong extra (chi de biet doi di tiep, khong tat toan keo).
    ...(f.status === "AET" || f.status === "PENS" ? { extra: { kind: f.status === "PENS" ? "PEN" as const : "AET" as const, finalHome: f.home_score, finalAway: f.away_score } } : {}) };
}

/** Chi lay tran da ket thuc co ty so, moi nhat truoc, toi da `last` tran. */
export function normalizeH2H(items: RawH2H[], last = 5): H2HItem[] {
  return items
    .filter((r) => statusOf(r.status) === "FT" && r.home_score !== null && r.away_score !== null)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, last)
    .map((r) => ({ date: r.date.slice(0, 10), home: r.home_team, away: r.away_team, score: `${r.home_score}-${r.away_score}`, competition: r.league_name ?? null }));
}

/** "Goalkeeper"/"Defender"/"Midfielder"/"Forward" -> G/D/M/F (squad.ts va nhat ky phut doc ma 1 chu cai). "Substitute" hoac la -> null. */
export const posCode = (s: string | null | undefined): string | null => { const t = String(s ?? "").toLowerCase(); return t.startsWith("goal") ? "G" : t.startsWith("def") ? "D" : t.startsWith("mid") ? "M" : t.startsWith("for") || t.startsWith("att") || t.startsWith("str") ? "F" : null; };
const minuteOf = (m: string | number | null): number => (m === null ? 0 : parseInt(String(m), 10) || 0);

export function buildDetail(f: RawFixture, lu: RawLineups | null): FixtureDetail {
  const teamOf = (side: "home" | "away") => (side === "home" ? f.home_team : f.away_team);
  const events: MatchEvent[] = [];
  for (const e of f.events ?? []) {
    const t = /goal/i.test(e.event_type) ? "goal" : /card/i.test(e.event_type) ? "card" : /sub/i.test(e.event_type) ? "subst" : null;
    if (!t) continue;
    events.push({ minute: minuteOf(e.minute), type: t, detail: t === "card" ? e.event_type.replace(/_/g, " ") : (e.extra_info ?? e.event_type), teamName: teamOf(e.team_side), playerId: null, playerName: e.player_name });
  }
  const cards = (side: "home" | "away", name: string) => {
    const mine = (f.events ?? []).filter((e) => e.team_side === side && e.player_name === name && /card/i.test(e.event_type));
    return { yellow: mine.filter((e) => /yellow/i.test(e.event_type)).length, red: mine.filter((e) => /red/i.test(e.event_type)).length };
  };
  let lineups: FixtureDetail["lineups"] = null, players: PlayerStat[] | null = null;
  if (lu?.available && lu.data) {
    const pid = (_side: string, p: RawPlayer) => canonPlayerId(p.name, p.shirt);   // trung tinh nguon, khong dinh ben nha/khach
    const side = (s: "home" | "away"): LineupSide => ({
      teamName: teamOf(s), formation: null, coach: (s === "home" ? f.home_coach : f.away_coach) ?? null,
      starters: lu.data![s].starters.map((p) => ({ id: pid(s, p), name: p.name, pos: posCode(p.position), grid: null, number: p.shirt })),
      subs: lu.data![s].subs.map((p) => ({ id: pid(s, p), name: p.name, pos: posCode(p.position), grid: null, number: p.shirt })),
    });
    lineups = { home: side("home"), away: side("away") };
    players = (["home", "away"] as const).flatMap((s) => [
      ...lu.data![s].starters.map((p) => ({ p, started: true })), ...lu.data![s].subs.map((p) => ({ p, started: false })),
    ].map(({ p, started }): PlayerStat => ({ id: pid(s, p), name: p.name, teamName: teamOf(s), minutes: p.mins_played ?? 0, rating: null, position: posCode(p.position), started, ...cards(s, p.name), fouls: null })));
  }
  return { providerFixtureId: String(f.id), status: statusOf(f.status), homeName: f.home_team, awayName: f.away_team, goalsHome: ft90(f.status, f.home_score), goalsAway: ft90(f.status, f.away_score),
    lineups, events, players, xg: null, stats: null, referee: null };
}

export class SportApi implements OddsProvider, FixtureProvider {
  readonly name = "sportapi" as const;
  private key: string; private fetchImpl: typeof fetch; private base: string;
  private state: QuotaState = { remaining: null, limit: null, used: 0 };
  private days = new Map<string, RawFixture[]>();
  private ids = new Map<string, { home: number; away: number }>();

  constructor(key: string, fetchImpl: typeof fetch = fetch.bind(globalThis), base = "https://sportapi.ai/api") { this.key = key; this.fetchImpl = fetchImpl; this.base = base; }
  quota(): QuotaState { return { ...this.state }; }
  covers(): boolean { return true; }
  async fixturesForSeason(): Promise<NormFixture[]> { return []; }   // khong dung lam nguon lich ca mua

  private async get<T>(path: string): Promise<T> {
    if (this.state.remaining !== null && this.state.remaining <= 0) throw new ProviderError("sportapi", "rate", "het han muc");
    this.state.used++;
    const r = await this.fetchImpl(this.base + path, { headers: { "X-Api-Key": this.key } });
    const day = r.headers.get("x-ratelimit-remaining"), month = r.headers.get("x-ratelimit-month-remaining"), lim = r.headers.get("x-ratelimit-limit");
    const rem = [day, month].filter((x): x is string => x !== null && x !== "").map(Number);
    if (rem.length) this.state.remaining = Math.min(...rem);   // lay nho nhat giua han muc ngay va thang
    if (lim) this.state.limit = Number(lim);
    if (r.status === 401) throw new ProviderError("sportapi", "auth", "khoa API sai hoac thieu");
    if (r.status === 429) throw new ProviderError("sportapi", "rate", "429 het han muc ngay hoac thang");
    if (!r.ok) throw new ProviderError("sportapi", "http", String(r.status));
    const j = await r.json() as { success?: boolean; error?: string };
    if (j.success === false) throw new ProviderError("sportapi", "shape", String(j.error ?? "success=false"));
    return j as T;
  }

  /** Mot lan goi cho CA ngay (moi giai), luu tam theo ngay; loc ra giai can. Ma doi duoc nho de tra H2H khong ton them luot. */
  async fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]> {
    if (!this.days.has(dateUtc)) {
      const j = await this.get<{ data: RawFixture[] }>(`/fixtures/date/${dateUtc}`);
      this.days.set(dateUtc, j.data ?? []);
      for (const f of j.data ?? []) this.ids.set(String(f.id), { home: f.home_id, away: f.away_id });
    }
    return this.days.get(dateUtc)!.filter((f) => f.kickoff_utc.slice(0, 10) === dateUtc && isLeague(league, f)).map((f) => toNorm(f, league, season));
  }

  async teamIdsFor(ids: string[]): Promise<Map<string, { home: number; away: number }>> {
    const out = new Map<string, { home: number; away: number }>();
    for (const id of ids) {
      if (!this.ids.has(id)) { const j = await this.get<{ fixture: RawFixture }>(`/fixtures/${id}`); this.ids.set(id, { home: j.fixture.home_id, away: j.fixture.away_id }); }
      out.set(id, this.ids.get(id)!);
    }
    return out;
  }

  /** Chan doan: tra nguyen du lieu H2H tho cua SportAPI (chua loc FT, chua cat 5 tran). */
  async headToHeadRaw(homeTeamId: number, awayTeamId: number): Promise<{ date: string; status: string; home_team: string; away_team: string; home_score: number | null; away_score: number | null; league_name?: string | null }[]> {
    const j = await this.get<{ data: RawH2H[] }>(`/fixtures/h2h/${homeTeamId}/${awayTeamId}`);
    return j.data ?? [];
  }

  async headToHead(homeTeamId: number, awayTeamId: number, last = 5): Promise<H2HItem[]> {
    const j = await this.get<{ data: RawH2H[] }>(`/fixtures/h2h/${homeTeamId}/${awayTeamId}`);
    return normalizeH2H(j.data ?? [], last);
  }

  /** Ket qua, su kien, doi hinh va phut thi dau (doi hinh chi co sau tran). 1 luot cho tran chua xong, 2 luot cho tran da xong. */
  async fixtureDetails(ids: string[]): Promise<FixtureDetail[]> {
    const out: FixtureDetail[] = [];
    for (const id of ids) {
      const { fixture } = await this.get<{ fixture: RawFixture }>(`/fixtures/${id}`);
      const lu = statusOf(fixture.status) === "FT" ? await this.get<RawLineups>(`/fixtures/${id}/lineups`) : null;
      out.push(buildDetail(fixture, lu));
    }
    return out;
  }

  // SportAPI khong co ke nha cai.
  async oddsForFixture(): Promise<BookOdds[]> { return []; }
  async oddsForLeagueDate(): Promise<Map<string, BookOdds[]>> { return new Map(); }
}
