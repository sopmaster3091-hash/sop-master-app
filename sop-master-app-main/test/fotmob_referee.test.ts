import { test } from "node:test";
import assert from "node:assert/strict";
import { FotmobReferee, fotmobFixtures, pagePropsOf, refereeFromMatchProps } from "../src/providers/fotmobReferee.ts";
import { h2hSupplement } from "../src/pipeline/sources.ts";
import type { NormFixture } from "../src/providers/types.ts";

const html = (pageProps: unknown) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script></html>`;
const league = html({ fixtures: { allMatches: [
  { id: 1, pageUrl: "/matches/lazio-vs-frosinone/2t636u#5749794", home: { name: "Frosinone" }, away: { name: "Lazio" }, status: { utcTime: "2026-12-18T17:30:00.000Z" } },
  { id: 2, pageUrl: "/matches/x-vs-y/abc#2", home: { name: "Inter" }, away: { name: "Monza" }, status: { utcTime: "2026-12-19T17:30:00.000Z", cancelled: true } },
  { id: 3, home: { name: "No" }, away: { name: "Url" }, status: { utcTime: "2026-12-19T17:30:00.000Z" } },
] } });
const match = html({ content: { matchFacts: { infoBox: { Referee: { text: "Simone Sozza", country: "Italy" } } } } });
const fx = (o: Partial<NormFixture> = {}): NormFixture => ({ providerFixtureId: "1785468", leagueCode: "SERIE_A", season: "2026", homeName: "Frosinone", awayName: "Lazio", kickoffUtc: "2026-12-18T17:30:00.000Z", status: "NS", goalsHome: null, goalsAway: null, ...o } as NormFixture);
const fakeFetch = (calls: string[]) => (async (u: string | URL | Request) => {
  const url = String(u); calls.push(url);
  if (url === "https://www.fotmob.com/leagues/55/overview/league") return new Response(league);
  if (url === "https://www.fotmob.com/matches/lazio-vs-frosinone/2t636u") return new Response(match);
  return new Response("", { status: 404 });
}) as typeof fetch;

test("fotmobFixtures bo tran huy / thieu pageUrl; refereeFromMatchProps loc gia tri rac", () => {
  const props = pagePropsOf(league);
  assert.equal(fotmobFixtures(props).length, 1);
  assert.equal(refereeFromMatchProps({ content: { matchFacts: { infoBox: { Referee: { text: "Simone Sozza" } } } } }), "Simone Sozza");
  assert.equal(refereeFromMatchProps({ content: { matchFacts: { infoBox: { Referee: { text: "TBC" } } } } }), null);
  assert.equal(refereeFromMatchProps({ content: {} }), null);
});

test("FotmobReferee: tim tran theo ten + gio, doc trong tai, cache trang giai", async () => {
  const calls: string[] = [], r = new FotmobReferee(fakeFetch(calls));
  assert.equal(await r.referee(fx()), "Simone Sozza");
  assert.equal(await r.referee(fx()), "Simone Sozza");
  assert.equal(calls.length, 2);                                   // 1 trang giai + 1 trang tran, lan hai dung cache
  assert.equal(await r.referee(fx({ homeName: "Roma", awayName: "Milan" })), null);   // khong khop tran nao -> null
  assert.equal(await r.referee(fx({ leagueCode: "LALIGA" as never })), null);          // giai chua tai duoc -> null
});

test("h2hSupplement.referee: lay tu FotMob truoc, khong goi trang lineups LiveScore khi da co", async () => {
  const calls: string[] = [];
  assert.equal(await h2hSupplement(fakeFetch(calls)).referee!(fx()), "Simone Sozza");
  assert.ok(!calls.some((u) => u.includes("livescore.com")));
});
