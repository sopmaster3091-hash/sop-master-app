// Ten trong tai tu TRANG TRAN cong khai cua FotMob: pageProps.content.matchFacts.infoBox.Referee.text (log 18/12/2026: co ca khi tran chua da,
// vd "Simone Sozza"; LiveScore thi khong co o bat ky trang/API nao). Tim tran: trang giai (pageProps.fixtures.allMatches) -> pageUrl -> trang tran.
// Doc khong chac chan thi tra null (CCRI de trong), khong doan.
import type { LeagueCode, NormFixture } from "./types.ts";
import { FOTMOB_LEAGUES } from "../pipeline/xgMatches.ts";
import { sameFixture } from "./nameMatch.ts";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const HEADERS = { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" };
const BAD = new Set(["n/a", "tbc", "unknown", "-", "referee"]);

export const pagePropsOf = (html: string): any => {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  try { return raw ? JSON.parse(raw)?.props?.pageProps ?? null : null; } catch { return null; }
};

export interface FotmobFixture { homeName: string; awayName: string; kickoffUtc: string; pageUrl: string }
/** pageProps cua trang giai -> moi tran (ke ca chua da, bo tran huy / thieu truong). */
export function fotmobFixtures(props: any): FotmobFixture[] {
  const list: any[] = props?.fixtures?.allMatches ?? props?.matches?.allMatches ?? [];
  const out: FotmobFixture[] = [];
  for (const m of list) {
    const home = m?.home?.longName || m?.home?.name, away = m?.away?.longName || m?.away?.name, t = m?.status?.utcTime;
    if (!home || !away || !t || Number.isNaN(Date.parse(t)) || m?.status?.cancelled || typeof m?.pageUrl !== "string" || !m.pageUrl.startsWith("/matches/")) continue;
    out.push({ homeName: home, awayName: away, kickoffUtc: new Date(t).toISOString(), pageUrl: m.pageUrl });
  }
  return out;
}

/** pageProps cua trang tran -> ten trong tai (hoac null). */
export function refereeFromMatchProps(props: any): string | null {
  const t = props?.content?.matchFacts?.infoBox?.Referee?.text;
  if (typeof t !== "string") return null;
  const s = t.replace(/\s+/g, " ").trim();
  return s.length >= 3 && s.length <= 60 && !BAD.has(s.toLowerCase()) ? s : null;
}

export class FotmobReferee {
  private leagues = new Map<string, Promise<FotmobFixture[]>>();
  private matches = new Map<string, Promise<string | null>>();
  private fetchImpl: typeof fetch;
  constructor(fetchImpl: typeof fetch = fetch.bind(globalThis)) { this.fetchImpl = fetchImpl; }

  private async page(url: string): Promise<any> {
    try {
      const r = await this.fetchImpl(url, { headers: HEADERS, redirect: "follow", signal: AbortSignal.timeout(20000) });
      return r.ok ? pagePropsOf(await r.text()) : null;
    } catch { return null; }
  }
  private league(code: LeagueCode): Promise<FotmobFixture[]> {
    const id = FOTMOB_LEAGUES[code];
    if (!id) return Promise.resolve([]);
    let p = this.leagues.get(code);
    if (!p) { p = this.page(`https://www.fotmob.com/leagues/${id}/overview/league`).then(fotmobFixtures); this.leagues.set(code, p); }
    return p;
  }
  async referee(fx: NormFixture): Promise<string | null> {
    const hits = (await this.league(fx.leagueCode as LeagueCode)).filter((f) => sameFixture(f, fx));
    if (hits.length !== 1) return null;                       // khong ra duy nhat mot tran -> khong doan
    const url = hits[0].pageUrl.split("#")[0];
    let p = this.matches.get(url);
    if (!p) { p = this.page(`https://www.fotmob.com${url}`).then(refereeFromMatchProps); this.matches.set(url, p); }
    return p;
  }
}
