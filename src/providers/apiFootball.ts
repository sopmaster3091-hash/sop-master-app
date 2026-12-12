// API-Football (api-sports.io). Gioi han goi Free: 100 luot/ngay, 10 luot/phut (theo trang huong dan cua ho).
// CHUA CHAY VOI KHOA THAT. Cau truc JSON viet theo tai lieu v3; kiem thu bang du lieu gia lap.
import type { BookOdds, FixtureDetail, FixtureProvider, LineupSide, MatchEvent, PlayerLine, PlayerStat, FixtureStatus, LeagueCode, NormFixture, OddsProvider, QuotaState, H2HItem } from "./types.ts";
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

interface RawOddsValue { value: string; odd: string }
interface RawOddsBet { id?: number; name: string; values: RawOddsValue[] }
interface RawOddsBook { name: string; bets: RawOddsBet[] }
interface RawOddsItem { bookmakers?: RawOddsBook[] }

const num = (s: string): number | null => { const x = Number(s); return Number.isFinite(x) && x > 1 ? x : null; };
const lineOf = (v: string): number | null => { const m = /([+-]?\d+(?:\.\d+)?)\s*$/.exec(v.trim()); return m ? Number(m[1]) : null; };

/** Rút gọn phản hồi /odds của API-Football về BookOdds. Chỉ lấy "Match Winner", "Asian Handicap", "Goals Over/Under" (cả trận). */
export function normalizeOdds(items: RawOddsItem[]): BookOdds[] {
  const out: BookOdds[] = [];
  for (const it of items) for (const b of it.bookmakers ?? []) {
    const rec: BookOdds = { name: b.name, ah: [], ou: [] };
    for (const bet of b.bets ?? []) {
      const n = bet.name.trim().toLowerCase();
      if (n === "match winner") {
        const g = (k: string) => num(bet.values.find((v) => v.value.trim().toLowerCase() === k)?.odd ?? "");
        const home = g("home"), draw = g("draw"), away = g("away");
        if (home && draw && away) rec.x12 = { home, draw, away };
      } else if (n === "asian handicap") {
        const home = new Map<number, number>(), away = new Map<number, number>();
        for (const v of bet.values) {
          const side = v.value.trim().toLowerCase().startsWith("home") ? "home" : v.value.trim().toLowerCase().startsWith("away") ? "away" : null;
          const line = lineOf(v.value), odd = num(v.odd);
          if (!side || line === null || !odd) continue;
          if (side === "home") home.set(line, odd); else away.set(-line, odd); // chấp của khách là đối của nhà
        }
        for (const [line, h] of home) { const a = away.get(line); if (a) rec.ah.push({ line, home: h, away: a }); }
      } else if (n === "goals over/under") {
        const over = new Map<number, number>(), under = new Map<number, number>();
        for (const v of bet.values) {
          const t = v.value.trim().toLowerCase();
          const line = lineOf(v.value), odd = num(v.odd);
          if (line === null || !odd) continue;
          if (t.startsWith("over")) over.set(line, odd); else if (t.startsWith("under")) under.set(line, odd);
        }
        for (const [line, o] of over) { const u = under.get(line); if (u) rec.ou.push({ line, over: o, under: u }); }
      }
    }
    if (rec.x12 || rec.ah.length || rec.ou.length) out.push(rec);
  }
  return out;
}

export function oddsByFixture(items: (RawOddsItem & { fixture?: { id: number } })[]): Map<string, BookOdds[]> {
  const m = new Map<string, BookOdds[]>();
  for (const it of items) {
    if (!it.fixture) continue;
    const id = String(it.fixture.id);
    m.set(id, [...(m.get(id) ?? []), ...normalizeOdds([it])]);
  }
  return m;
}

// ---- chi tiet tran (fixtures?ids=...) ----
interface RawPlayerRef { id?: number; name?: string; pos?: string; grid?: string }
interface RawDetail {
  fixture: { id: number; referee?: string | null; status: { short: string } };
  teams: { home: { name: string }; away: { name: string } };
  goals: { home: number | null; away: number | null };
  events?: { time: { elapsed: number; extra?: number | null }; team: { name: string }; player: { id?: number | null; name?: string | null }; type: string; detail: string }[];
  lineups?: { team: { name: string }; coach?: { name?: string | null }; formation?: string | null; startXI?: { player: RawPlayerRef }[]; substitutes?: { player: RawPlayerRef }[] }[];
  statistics?: { team: { name: string }; statistics: { type: string; value: number | string | null }[] }[];
  players?: { team: { name: string }; players: { player: { id: number; name: string }; statistics: { games?: { minutes?: number | null; position?: string | null; rating?: string | null; substitute?: boolean }; cards?: { yellow?: number; red?: number }; fouls?: { committed?: number | null } }[] }[] }[];
}
const toLine = (p: RawPlayerRef): PlayerLine => ({ id: String(p.id ?? ""), name: p.name ?? "", pos: p.pos ?? null, grid: p.grid ?? null });
const statNum = (v: number | string | null | undefined): number | null => { if (v === null || v === undefined) return null; const n = Number(String(v).replace("%", "")); return Number.isFinite(n) ? n : null; };

export function normalizeDetail(d: RawDetail): FixtureDetail {
  const homeName = d.teams.home.name, awayName = d.teams.away.name;
  const side = (l: NonNullable<RawDetail["lineups"]>[number]): LineupSide => ({
    teamName: l.team.name, formation: l.formation ?? null, coach: l.coach?.name ?? null,
    starters: (l.startXI ?? []).map((x) => toLine(x.player)), subs: (l.substitutes ?? []).map((x) => toLine(x.player)),
  });
  let lineups: FixtureDetail["lineups"] = null;
  if (d.lineups && d.lineups.length >= 2) {
    const h = d.lineups.find((l) => l.team.name === homeName), a = d.lineups.find((l) => l.team.name === awayName);
    if (h && a) lineups = { home: side(h), away: side(a) };
  }
  const events: MatchEvent[] | null = d.events ? d.events.flatMap((e): MatchEvent[] => {
    const t = e.type.toLowerCase();
    const type = t === "goal" ? "goal" : t === "card" ? "card" : t === "subst" ? "subst" : null;
    return type ? [{ minute: e.time.elapsed + (e.time.extra ?? 0), type, detail: e.detail, teamName: e.team.name, playerId: e.player.id != null ? String(e.player.id) : null, playerName: e.player.name ?? null }] : [];
  }) : null;
  const players: PlayerStat[] | null = d.players && d.players.length ? d.players.flatMap((t) => t.players.map((p): PlayerStat => {
    const st = p.statistics[0] ?? {};
    const g = st.games ?? {};
    const rating = g.rating != null ? Number(g.rating) : null;
    return { id: String(p.player.id), name: p.player.name, teamName: t.team.name, minutes: g.minutes ?? 0, rating: rating !== null && Number.isFinite(rating) ? rating : null,
      position: g.position ?? null, started: g.substitute === undefined ? null : !g.substitute, yellow: st.cards?.yellow ?? 0, red: st.cards?.red ?? 0, fouls: st.fouls?.committed ?? null };
  })) : null;
  let xg: FixtureDetail["xg"] = null, stats: FixtureDetail["stats"] = null;
  if (d.statistics && d.statistics.length >= 2) {
    const get = (team: string, type: string) => statNum(d.statistics!.find((s) => s.team.name === team)?.statistics.find((x) => x.type.toLowerCase() === type)?.value);
    const xh = get(homeName, "expected_goals"), xa = get(awayName, "expected_goals");
    xg = xh !== null || xa !== null ? { home: xh, away: xa } : null;
    stats = { foulsHome: get(homeName, "fouls"), foulsAway: get(awayName, "fouls"), cornersHome: get(homeName, "corner kicks"), cornersAway: get(awayName, "corner kicks") };
  }
  return { providerFixtureId: String(d.fixture.id), status: STATUS[d.fixture.status.short] ?? "NS", homeName, awayName, goalsHome: d.goals.home, goalsAway: d.goals.away, lineups, events, players, xg, stats, referee: d.fixture.referee ?? null };
}

interface RawH2H {
  fixture: { date: string; status: { short: string } };
  league?: { name?: string };
  teams: { home: { name: string }; away: { name: string } };
  goals: { home: number | null; away: number | null };
}
const FINISHED = new Set(["FT", "AET", "PEN"]);
/** Chi lay tran da ket thuc co ty so, moi nhat truoc, toi da `last` tran. Ham thuan, de test. */
export function normalizeH2H(items: RawH2H[], last = 5): H2HItem[] {
  return items
    .filter((r) => FINISHED.has(r.fixture.status.short) && r.goals.home !== null && r.goals.away !== null)
    .sort((a, b) => b.fixture.date.localeCompare(a.fixture.date))
    .slice(0, last)
    .map((r) => ({ date: r.fixture.date.slice(0, 10), home: r.teams.home.name, away: r.teams.away.name, score: `${r.goals.home}-${r.goals.away}`, competition: r.league?.name ?? null }));
}

export class ApiFootball implements FixtureProvider, OddsProvider {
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

  private async get(path: string, params: Record<string, string>): Promise<{ response: unknown[]; errors: unknown; paging: { current: number; total: number } }> {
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
    const j = (await r.json()) as { response?: unknown[]; errors?: unknown; paging?: { current?: number; total?: number } };
    const errs = j.errors;
    const hasErr = Array.isArray(errs) ? errs.length > 0 : errs && typeof errs === "object" && Object.keys(errs as object).length > 0;
    if (hasErr) {
      const e = errs as Record<string, string>;
      if (e.plan) throw new ProviderError("apifootball", "plan", e.plan);
      if (e.token) throw new ProviderError("apifootball", "auth", e.token);
      if (e.requests || e.rateLimit) throw new ProviderError("apifootball", "rate", JSON.stringify(errs));
      throw new ProviderError("apifootball", "shape", JSON.stringify(errs));
    }
    return { response: j.response ?? [], errors: errs, paging: { current: j.paging?.current ?? 1, total: j.paging?.total ?? 1 } };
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

  async fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]> {
    const { response } = await this.get("/fixtures", { league: String(API_FOOTBALL_LEAGUE_ID[league]), season, date: dateUtc });
    return (response as RawFixture[]).map((f) => normalizeApiFootball(f, league));
  }

  async oddsForFixture(providerFixtureId: string): Promise<BookOdds[]> {
    const { response } = await this.get("/odds", { fixture: providerFixtureId });
    return normalizeOdds(response as RawOddsItem[]);
  }

  async oddsForLeagueDate(league: LeagueCode, season: string, dateUtc: string): Promise<Map<string, BookOdds[]>> {
    const out = new Map<string, BookOdds[]>();
    for (let page = 1; page <= 5; page++) {
      const { response, paging } = await this.get("/odds", { league: String(API_FOOTBALL_LEAGUE_ID[league]), season, date: dateUtc, page: String(page) });
      for (const [k, v] of oddsByFixture(response as (RawOddsItem & { fixture?: { id: number } })[])) out.set(k, [...(out.get(k) ?? []), ...v]);
      if (page >= paging.total) break;
    }
    return out;
  }

  async fixtureDetails(ids: string[]): Promise<FixtureDetail[]> {
    const out: FixtureDetail[] = [];
    for (let i = 0; i < ids.length; i += 20) {
      const { response } = await this.get("/fixtures", { ids: ids.slice(i, i + 20).join("-") });
      out.push(...(response as RawDetail[]).map(normalizeDetail));
    }
    return out;
  }

  async teamIdsFor(ids: string[]): Promise<Map<string, { home: number; away: number }>> {
    const out = new Map<string, { home: number; away: number }>();
    for (let i = 0; i < ids.length; i += 20) {
      const { response } = await this.get("/fixtures", { ids: ids.slice(i, i + 20).join("-") });
      for (const r of response as { fixture: { id: number }; teams: { home: { id: number }; away: { id: number } } }[]) {
        out.set(String(r.fixture.id), { home: r.teams.home.id, away: r.teams.away.id });
      }
    }
    return out;
  }

  async headToHead(homeTeamId: number, awayTeamId: number, last = 5): Promise<H2HItem[]> {
    const { response } = await this.get("/fixtures/headtohead", { h2h: `${homeTeamId}-${awayTeamId}`, last: String(last) });
    return normalizeH2H(response as RawH2H[], last);
  }
}
