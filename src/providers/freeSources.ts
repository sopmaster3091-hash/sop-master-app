// Nguon mien phi ghep: lich + doi hinh tu LiveScore, keo tu ESPN (ghep tran theo ten doi + gio da).
// Nguon cho GD2/GD3. Chua ho tro GD4b (chi tiet sau tran).
import { sameClub } from "./nameMatch.ts";
export { sameClub };
import type { BookOdds, FixtureDetail, FixtureProvider, LeagueCode, NormFixture, OddsProvider, QuotaState } from "./types.ts";
import { ProviderError } from "./types.ts";
import type { LiveScore } from "./liveScore.ts";
import type { EspnEvent, EspnOdds } from "./espnOdds.ts";

/** Ghep tran LiveScore -> su kien ESPN. Chi nhan khi duy nhat mot ung vien: ca hai doi khop va lech gio da <= 3 gio. */
export function matchEvents(fixtures: NormFixture[], events: EspnEvent[]): Map<string, EspnEvent> {
  const out = new Map<string, EspnEvent>();
  for (const f of fixtures) {
    const k = new Date(f.kickoffUtc).getTime();
    const hits = events.filter((e) => Math.abs(new Date(e.kickoffUtc).getTime() - k) <= 3 * 3600000 && sameClub(f.homeName, e.homeName) && sameClub(f.awayName, e.awayName));
    if (hits.length === 1) out.set(f.providerFixtureId, hits[0]);
  }
  return out;
}

/** Mot cong keo: tra cac tran trong ngay UTC kem keo. ESPN la cong dau tien; them cong moi (vd BongdaInfo) chi can cai dat giao dien nay. */
export interface OddsFeed {
  readonly name: string; eventsOnUtcDate(league: LeagueCode, dateUtc: string): Promise<EspnEvent[]>;
  /** Tuy chon: kèo day du (chap, tai/xiu) cua MOT tran da ghep; khong co thi dung ev.books. */
  detail?(ev: EspnEvent): Promise<BookOdds[]>;
  /** Tuy chon: giai thich vi sao mot tran khong co kèo. */
  diagnose?(home: string, away: string, kickoffUtc: string): Promise<string>;
}

/** Chay tat ca cong SONG SONG; cong loi (ProviderError) bi bo qua, khong keo cac cong khac. Loi lap trinh (khac ProviderError) van nem ra. */
async function settle<T>(jobs: Promise<T>[]): Promise<T[]> {
  const rs = await Promise.allSettled(jobs);
  const out: T[] = [];
  for (const r of rs) {
    if (r.status === "fulfilled") out.push(r.value);
    else if (!(r.reason instanceof ProviderError)) throw r.reason;
  }
  return out;
}
/** Nhu settle nhung giu nguyen vi tri: cong loi tra danh sach rong, de lists[0] luon la ESPN. */
async function settleKeep(jobs: Promise<BookOdds[]>[]): Promise<BookOdds[][]> {
  const rs = await Promise.allSettled(jobs);
  return rs.map((r) => { if (r.status === "fulfilled") return r.value; if (!(r.reason instanceof ProviderError)) throw r.reason; return [] as BookOdds[]; });
}
const mergeBooks = (lists: BookOdds[][]): BookOdds[] => { const seen = new Set<string>(); return lists.flat().filter((b) => { const k = b.name.toLowerCase(); return seen.has(k) ? false : (seen.add(k), true); }); };

/** Mot nha cai du bo ba kèo cua GD2 (1X2 + chap + tai/xiu). */
const isComplete = (b: BookOdds): boolean => !!b.x12 && b.ah.length > 0 && b.ou.length > 0;

export class FreeSources implements FixtureProvider, OddsProvider {
  readonly name = "livescore" as const;
  private ls: LiveScore; private espn: EspnOdds; private feeds: OddsFeed[];
  private now: () => number;
  /** extraPrimary (mac dinh BAT): cong phu (BongdaInfo) co it nhat mot nha cai du 1X2 + chap + tai/xiu cho tran thi CHI dung cong phu, bo ESPN, de moi moc GD2 doc cung mot nguon
   *  (tron nhieu nguon se tao dich chuyen gia khi tap nha cai doi giua hai moc). Cong phu khong co hoac thieu thi lui ve gop nhu cu. */
  private extraPrimary: boolean;
  constructor(ls: LiveScore, espn: EspnOdds, extraFeeds: OddsFeed[] = [], now: () => number = Date.now, extraPrimary = true) { this.ls = ls; this.espn = espn; this.feeds = [espn, ...extraFeeds]; this.now = now; this.extraPrimary = extraPrimary; }

  /** lists[0] la ESPN, con lai la cong phu theo thu tu. */
  private pick(lists: BookOdds[][]): BookOdds[] {
    if (this.extraPrimary && lists.length > 1) {
      const extra = mergeBooks(lists.slice(1));
      if (extra.some(isComplete)) return extra;
    }
    return mergeBooks(lists);
  }

  private async booksOf(feed: OddsFeed, ev: EspnEvent | undefined): Promise<BookOdds[]> {
    if (!ev) return [];
    if (!feed.detail) return ev.books;
    const d = await feed.detail(ev).catch((e) => { if (e instanceof ProviderError) return [] as BookOdds[]; throw e; });
    return d.length ? d : ev.books;
  }

  /** Ly do thieu kèo, tung cong mot (cong nao co diagnose). */
  async whyNoOdds(home: string, away: string, kickoffUtc: string): Promise<string> {
    const out: string[] = [];
    for (const f of this.feeds) if (f.diagnose) out.push(`${f.name}: ${await f.diagnose(home, away, kickoffUtc)}`);
    return out.join(" | ");
  }

  covers(_league: LeagueCode): boolean { return true; }
  quota(): QuotaState { return { remaining: null, limit: null, used: this.ls.quota().used + this.espn.used }; }
  async fixturesForSeason(): Promise<NormFixture[]> { throw new ProviderError("livescore", "shape", "khong co lich ca mua; chi lay theo ngay"); }
  /** Lich theo ngay UTC: LiveScore va ESPN SONG SONG, gop lai (tran chi ESPN co thi them vao, id "espn:..."). Mot nguon loi thi dung nguon con lai. */
  async fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]> {
    const [lsr, esr] = await Promise.allSettled([this.ls.fixturesOnDate(league, season, dateUtc), this.espn.eventsOnUtcDate(league, dateUtc)]);
    for (const r of [lsr, esr]) if (r.status === "rejected" && !(r.reason instanceof ProviderError)) throw r.reason;
    if (lsr.status === "rejected" && esr.status === "rejected") throw lsr.reason;
    const base = lsr.status === "fulfilled" ? lsr.value : [];
    if (esr.status !== "fulfilled") return base;
    const used = new Set([...matchEvents(base, esr.value).values()].map((e) => e.id));
    const extra: NormFixture[] = esr.value.filter((e) => !used.has(e.id) && new Date(e.kickoffUtc).getTime() >= this.now())
      .map((e) => ({ provider: "espn" as const, providerFixtureId: `espn:${e.id}`, leagueCode: league, season, kickoffUtc: e.kickoffUtc, status: "NS" as const, homeName: e.homeName, awayName: e.awayName, goalsHome: null, goalsAway: null }));
    return [...base, ...extra];
  }

  /** Lich LiveScore va moi cong keo chay song song; kèo cua tung tran gom tu moi cong ghep duoc (nhieu nha cai hon -> dong thuan keo manh hon). */
  async oddsForLeagueDate(league: LeagueCode, season: string, dateUtc: string): Promise<Map<string, BookOdds[]>> {
    const [fx, ...feedEvents] = await Promise.all([this.ls.fixturesOnDate(league, season, dateUtc), ...this.feeds.map((f) => f.eventsOnUtcDate(league, dateUtc).catch((e) => { if (e instanceof ProviderError) return [] as EspnEvent[]; throw e; }))]);
    const out = new Map<string, BookOdds[]>();
    if (!fx.length) return out;
    const per = feedEvents.map((evs) => matchEvents(fx, evs));
    await Promise.all(fx.map(async (f) => {
      const books = this.pick(await Promise.all(per.map((m, i) => this.booksOf(this.feeds[i], m.get(f.providerFixtureId)))));
      if (books.length) out.set(f.providerFixtureId, books);
    }));
    return out;
  }

  async oddsForFixture(providerFixtureId: string): Promise<BookOdds[]> {
    const f = this.ls.known(providerFixtureId);
    if (!f) return [];
    const lists = await settleKeep(this.feeds.map(async (feed) => this.booksOf(feed, matchEvents([f], await feed.eventsOnUtcDate(f.leagueCode, f.kickoffUtc.slice(0, 10))).get(providerFixtureId))));
    return this.pick(lists);
  }

  /** Doi hinh: LiveScore va ESPN hoi SONG SONG; uu tien LiveScore, thieu thi dung ESPN. Tran nao ca hai deu chua du 11 nguoi thi lineups = null (GD3 cho luot sau). */
  lineupDiag = new Map<string, string>();
  private espnDiag = new Map<string, string>();
  private espnNote(id: string, s: string): void { this.espnDiag.set(id, s); }
  async fixtureDetails(ids: string[], opts?: { lineupsOnly?: boolean }): Promise<FixtureDetail[]> {
    const espnLineups = async (id: string): Promise<FixtureDetail["lineups"]> => {
      const f = this.ls.known(id);
      if (!f) { this.espnNote(id, "nguon chua nap lich ngay nen khong biet tran"); return null; }
      const ev = matchEvents([f], await this.espn.eventsOnUtcDate(f.leagueCode, f.kickoffUtc.slice(0, 10))).get(id);
      if (!ev) { this.espnNote(id, "khong ghep duoc tran"); return null; }
      const lu = await this.espn.lineupFor(f.leagueCode, ev.id, f.homeName, f.awayName);
      this.espnNote(id, lu ? "du 11+11" : "chua cong bo");
      return lu;
    };
    const [primary, secondary] = await Promise.all([
      this.ls.fixtureDetails(ids, opts).catch((e) => { if (e instanceof ProviderError && opts?.lineupsOnly) return [] as FixtureDetail[]; throw e; }),
      Promise.all(ids.map((id) => espnLineups(id).catch((e) => { if (e instanceof ProviderError) { this.espnNote(id, `LOI ${e.message}`); return null; } throw e; }))),
    ]);
    const byId = new Map(primary.map((d) => [d.providerFixtureId, d]));
    for (const id of ids) this.lineupDiag.set(id, `${this.ls.lineupDiag.get(id) ?? "livescore: khong tra loi"} | espn: ${this.espnDiag.get(id) ?? "loi/khong tra loi"}`);
    const out: FixtureDetail[] = [];
    ids.forEach((id, i) => {
      const f = this.ls.known(id);
      const d = byId.get(id) ?? (f ? { providerFixtureId: id, status: f.status, homeName: f.homeName, awayName: f.awayName, goalsHome: f.goalsHome, goalsAway: f.goalsAway, lineups: null, events: null, players: null, xg: null, stats: null, referee: null } : null);
      if (!d) return;
      if (!d.lineups && secondary[i]) d.lineups = secondary[i];
      out.push(d);
    });
    return out;
  }
}
