// Nguon cho GD4b: SportAPI (ty so, su kien, phut thi dau, the phat) + xG sau tran tu LiveScore.
// SportAPI khong co xG nen xG lay them tu LiveScore; thieu xG thi de trong (giao dien ghi "xG se cap nhat").
import type { BookOdds, FixtureDetail, FixtureProvider, LeagueCode, NormFixture, OddsProvider, QuotaState } from "./types.ts";
import { ProviderError } from "./types.ts";
import type { SportApi } from "./sportApi.ts";
import type { LiveScore } from "./liveScore.ts";

export class AuditSources implements FixtureProvider, OddsProvider {
  readonly name = "sportapi" as const;
  private sport: SportApi; private ls: LiveScore;
  private known = new Map<string, NormFixture>();
  private detailCache = new Map<string, FixtureDetail>();   // trong mot lan chay: ghi phut (results) va the/goc (stats4a) dung chung, khong ton luot lan hai
  constructor(sport: SportApi, ls: LiveScore) { this.sport = sport; this.ls = ls; }

  covers(_league: LeagueCode): boolean { return true; }
  quota(): QuotaState { const q = this.sport.quota(); return { remaining: q.remaining, limit: q.limit, used: q.used + this.ls.quota().used }; }
  async fixturesForSeason(): Promise<NormFixture[]> { return []; }
  async fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]> {
    const list = await this.sport.fixturesOnDate(league, season, dateUtc);
    for (const f of list) this.known.set(f.providerFixtureId, f);
    return list;
  }
  async oddsForFixture(): Promise<BookOdds[]> { return []; }
  async oddsForLeagueDate(): Promise<Map<string, BookOdds[]>> { return new Map(); }

  xgFor(f: NormFixture) { return this.ls.xgFor(f); }
  cornersFor(f: NormFixture) { return this.ls.cornersFor(f); }
  cardsFor(f: NormFixture) { return this.ls.cardsFor(f); }

  async fixtureDetails(ids: string[]): Promise<FixtureDetail[]> {
    const miss = ids.filter((i) => !this.detailCache.has(i));
    const fetched = miss.length ? await this.sport.fixtureDetails(miss) : [];
    for (const d of fetched) {
      const f = this.known.get(d.providerFixtureId);
      if (d.status !== "FT" || d.xg !== null || !f) continue;
      try { d.xg = await this.ls.xgFor(f); }
      catch (e) { if (!(e instanceof ProviderError)) throw e; /* xG la phan bo sung: LiveScore loi thi de trong, khong lam hong GD4b */ }
    }
    // Chi nho tran da FT (tran chua xong thi lan sau phai hoi lai)
    for (const d of fetched) if (d.status === "FT") this.detailCache.set(d.providerFixtureId, d);
    return ids.map((i) => this.detailCache.get(i) ?? fetched.find((d) => d.providerFixtureId === i)).filter((d): d is FixtureDetail => !!d);
  }
}
