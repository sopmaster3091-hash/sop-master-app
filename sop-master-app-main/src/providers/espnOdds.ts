// ESPN (site.api.espn.com): keo tu MOT nha cai (thuong la DraftKings), dang tien My. Chi nhan MOT ngay moi lan goi (dates=YYYYMMDD; khoang ngay tra 400).
// Doc phong thu: thieu truong nao bo truong do, khong doan.
import type { BookOdds, FixtureDetail, LeagueCode, LineupSide, PlayerLine, QuotaState } from "./types.ts";
import { canonPlayerId } from "./playerKey.ts";
import { ProviderError } from "./types.ts";

export const ESPN_SLUG: Record<LeagueCode, string> = { EPL: "eng.1", LALIGA: "esp.1", SERIE_A: "ita.1", BUNDESLIGA: "ger.1", LIGUE_1: "fra.1", C1: "uefa.champions", C2: "uefa.europa", C3: "uefa.europa.conf" };

/** +135 -> 2.35 ; -175 -> 1.571. "EVEN" = +100. Khong hop le -> null. */
export function americanToDecimal(v: unknown): number | null {
  let a: number;
  if (typeof v === "number") a = v;
  else if (typeof v === "string") { const s = v.trim().toUpperCase(); a = s === "EVEN" || s === "EV" ? 100 : Number(s.replace("+", "")); }
  else return null;
  if (!Number.isFinite(a) || a === 0 || Math.abs(a) < 100) return null;
  return a > 0 ? 1 + a / 100 : 1 + 100 / Math.abs(a);
}

interface RawSide { favorite?: boolean; moneyLine?: unknown; spreadOdds?: unknown }
interface RawOdds { provider?: { name?: string; displayName?: string }; overUnder?: unknown; spread?: unknown; overOdds?: unknown; underOdds?: unknown; homeTeamOdds?: RawSide; awayTeamOdds?: RawSide; drawOdds?: { moneyLine?: unknown } }

export function bookFromEspn(o: RawOdds | null | undefined): BookOdds | null {
  if (!o) return null;   // ESPN co luc tra odds: [null]; truoc day gay "Cannot read properties of null (reading 'provider')"
  const rec: BookOdds = { name: o.provider?.displayName ?? o.provider?.name ?? "ESPN", ah: [], ou: [] };
  const h = americanToDecimal(o.homeTeamOdds?.moneyLine), d = americanToDecimal(o.drawOdds?.moneyLine), a = americanToDecimal(o.awayTeamOdds?.moneyLine);
  if (h && d && a) rec.x12 = { home: h, draw: d, away: a };
  // Chap: ESPN cho so chap cua DOI CUA TREN. Duong chap theo doi nha: am = nha chap. Xac dinh cua tren bang co favorite, khong tin dau cua spread.
  const s = Number(o.spread);
  const hs = americanToDecimal(o.homeTeamOdds?.spreadOdds), as = americanToDecimal(o.awayTeamOdds?.spreadOdds);
  if (o.spread !== undefined && o.spread !== null && Number.isFinite(s) && hs && as) {
    const homeFav = o.homeTeamOdds?.favorite === true, awayFav = o.awayTeamOdds?.favorite === true;
    if (s === 0) rec.ah.push({ line: 0, home: hs, away: as });
    else if (homeFav !== awayFav) rec.ah.push({ line: homeFav ? -Math.abs(s) : Math.abs(s), home: hs, away: as });
  }
  const line = Number(o.overUnder), ov = americanToDecimal(o.overOdds), un = americanToDecimal(o.underOdds);
  if (o.overUnder !== undefined && o.overUnder !== null && Number.isFinite(line) && ov && un) rec.ou.push({ line, over: ov, under: un });
  return rec.x12 || rec.ah.length || rec.ou.length ? rec : null;
}

export interface EspnEvent {
  id: string; homeName: string; awayName: string; kickoffUtc: string; books: BookOdds[];
  /** Chi BongdaInfo co: ma giai (leagueID) va nhan giai cua hang, link chi tiet lay tu chinh trang. */
  leagueId?: string; leagueLabel?: string; detailUrl?: string;
}

export function parseScoreboard(json: unknown): EspnEvent[] {
  const events = ((json as { events?: unknown[] } | null)?.events ?? []) as { id?: string; date?: string; competitions?: { competitors?: { homeAway?: string; team?: { displayName?: string; name?: string } }[]; odds?: RawOdds[] }[] }[];
  const out: EspnEvent[] = [];
  for (const ev of events) {
    const c = ev.competitions?.[0];
    const home = c?.competitors?.find((x) => x.homeAway === "home")?.team, away = c?.competitors?.find((x) => x.homeAway === "away")?.team;
    const t = ev.date ? new Date(ev.date).getTime() : NaN;
    if (!ev.id || !home || !away || !Number.isFinite(t)) continue;
    out.push({ id: String(ev.id), homeName: home.displayName ?? home.name ?? "", awayName: away.displayName ?? away.name ?? "", kickoffUtc: new Date(t).toISOString(),
      books: (c?.odds ?? []).map(bookFromEspn).filter((b): b is BookOdds => b !== null) });
  }
  return out;
}

const HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*", "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
  "Origin": "https://www.espn.com", "Referer": "https://www.espn.com/",
};

// ---- Doi hinh tu ESPN /summary (rosters[]). Chi co sau khi doi hinh duoc cong bo; truoc do roster rong -> null. Khoa theo tai lieu ESPN, CHUA doi chieu voi doi hinh that. ----
interface RawRoster { homeAway?: string; team?: { displayName?: string }; formation?: string; roster?: { starter?: boolean; jersey?: string | number; athlete?: { displayName?: string; fullName?: string }; position?: { abbreviation?: string }; formationPlace?: string | number }[] }
const espnPos = (a: string | undefined): string | null => {
  const t = String(a ?? "").toUpperCase();
  if (!t || t === "SUB") return null;
  if (t === "G" || t === "GK") return "G";
  if (t.includes("M")) return "M";               // DM, CM, AM, LM, RM
  if (t.includes("D") || t.endsWith("B")) return "D";   // CD, LB, RB, SW
  if (t.includes("F") || t.includes("S") || t.includes("W")) return "F";   // F, CF, LF, RF, SS, LW, RW
  return null;
};
export function normalizeEspnLineups(summary: unknown, homeName: string, awayName: string): FixtureDetail["lineups"] {
  const rs = ((summary as { rosters?: RawRoster[] } | null)?.rosters ?? []) as RawRoster[];
  const pick = (side: "home" | "away", idx: number) => rs.find((r) => r.homeAway === side) ?? (rs.every((r) => !r.homeAway) ? rs[idx] : undefined);
  const build = (r: RawRoster | undefined, teamName: string): LineupSide | null => {
    if (!r || !Array.isArray(r.roster)) return null;
    const line = (e: NonNullable<RawRoster["roster"]>[number]): PlayerLine => {
      const name = String(e.athlete?.displayName ?? e.athlete?.fullName ?? "").trim();
      const n = Number(e.jersey); const number = Number.isFinite(n) && n > 0 && e.jersey !== "" ? n : null;
      return { id: name ? canonPlayerId(name, number) : "", name, pos: espnPos(e.position?.abbreviation), grid: null, number };
    };
    const starters = r.roster.filter((e) => e.starter === true).map(line);
    if (starters.length !== 11 || starters.some((p) => !p.id) || new Set(starters.map((p) => p.id)).size !== 11) return null;
    if (starters.every((p) => p.pos !== null) && starters.filter((p) => p.pos === "G").length !== 1) return null;
    const fo = String(r.formation ?? "").trim();
    return { teamName, formation: /^\d(-\d){1,4}$/.test(fo) ? fo : null, coach: null, starters, subs: r.roster.filter((e) => e.starter !== true).map(line) };
  };
  const h = build(pick("home", 0), homeName), a = build(pick("away", 1), awayName);
  return h && a ? { home: h, away: a } : null;
}

export class EspnOdds {
  readonly name = "espn";
  private state: QuotaState = { remaining: null, limit: null, used: 0 };
  private cache = new Map<string, EspnEvent[]>();
  private fetchImpl: typeof fetch; private base: string; private sleep: (ms: number) => Promise<void>;
  constructor(fetchImpl: typeof fetch = fetch.bind(globalThis), base = "https://site.api.espn.com/apis/site/v2/sports/soccer", sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
    this.fetchImpl = fetchImpl; this.base = base; this.sleep = sleep;
  }
  get used(): number { return this.state.used; }

  private async day(league: LeagueCode, compact: string): Promise<EspnEvent[]> {
    const k = `${league}|${compact}`;
    const hit = this.cache.get(k);
    if (hit) return hit;
    let last = "";
    for (let i = 0; i < 3; i++) {
      this.state.used += 1;
      try {
        const r = await this.fetchImpl(`${this.base}/${ESPN_SLUG[league]}/scoreboard?dates=${compact}`, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
        if (r.status === 429 || r.status >= 500) { last = String(r.status); await this.sleep(1500 * (i + 1)); continue; }
        if (!r.ok) throw new ProviderError("livescore", "http", `espn ${r.status}`);
        const list = parseScoreboard(await r.json());
        this.cache.set(k, list);
        return list;
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        last = String(e); await this.sleep(1500 * (i + 1));
      }
    }
    throw new ProviderError("livescore", "http", `espn het lan thu: ${last}`);
  }

  /** Doi hinh truoc tran tu ESPN (nguon thu hai). null neu chua cong bo. */
  async lineupFor(league: LeagueCode, eventId: string, homeName: string, awayName: string): Promise<FixtureDetail["lineups"]> {
    let last = "";
    for (let i = 0; i < 3; i++) {
      this.state.used += 1;
      try {
        const r = await this.fetchImpl(`${this.base}/${ESPN_SLUG[league]}/summary?event=${encodeURIComponent(eventId)}`, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
        if (r.status === 404) return null;
        if (r.status === 429 || r.status >= 500) { last = String(r.status); await this.sleep(1500 * (i + 1)); continue; }
        if (!r.ok) throw new ProviderError("livescore", "http", `espn ${r.status}`);
        return normalizeEspnLineups(await r.json(), homeName, awayName);
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        last = String(e); await this.sleep(1500 * (i + 1));
      }
    }
    throw new ProviderError("livescore", "http", `espn het lan thu: ${last}`);
  }

  /** Cac tran co gio da trong ngay UTC. ESPN xep ngay theo gio My nen lay ngay X va X-1 roi loc theo gio da. */
  async eventsOnUtcDate(league: LeagueCode, dateUtc: string): Promise<EspnEvent[]> {
    const d0 = new Date(dateUtc + "T00:00:00Z"), prev = new Date(d0.getTime() - 86400000);
    const c = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
    const all = [...await this.day(league, c(d0)), ...await this.day(league, c(prev))];
    const seen = new Set<string>();
    return all.filter((e) => e.kickoffUtc.slice(0, 10) === dateUtc && !seen.has(e.id) && !!seen.add(e.id));
  }
}
