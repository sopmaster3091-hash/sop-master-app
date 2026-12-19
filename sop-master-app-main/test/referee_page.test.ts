import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRefereeFromHtml, refereePaths } from "../src/providers/refereePage.ts";
import { sameReferee } from "../src/providers/footballDataCsv.ts";
import { cardInputsFrom } from "../src/pipeline/cardRisk.ts";
import type { CardStats } from "../src/pipeline/cardRisk.ts";
import { makeRefereeOf } from "../src/pipeline/refereeOf.ts";
import type { NormFixture } from "../src/providers/types.ts";

// LUU Y: HTML duoi day la GIA LAP theo mo ta cua nguoi dung va cau truc __NEXT_DATA__ da biet cua trang H2H. Chua doi chieu voi trang LiveScore that.
const page = (event: unknown, body = "") => `<html><body>${body}<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { initialEventData: { event } } } })}</script></body></html>`;

test("Trong tai tu JSON: khoa referee la chuoi, hoac doi tuong co name", () => {
  assert.equal(parseRefereeFromHtml(page({ refereeName: "T. Gerach" })), "T. Gerach");
  assert.equal(parseRefereeFromHtml(page({ details: { referee: { name: "Michael Oliver", country: "England" } } })), "Michael Oliver");
});

test("Khong lay nham trong tai cua tran khac nam trong nhanh headToHead", () => {
  const html = page({ headToHead: { h2h: [{ events: [{ referee: "X Other" }] }] } });
  assert.equal(parseRefereeFromHtml(html), null);
});

test("Du phong theo van ban: 'Referee T. Gerach'; bo gia tri rac (Referee, R, TBC)", () => {
  assert.equal(parseRefereeFromHtml("<div><span>Referee</span> <span>T. Gerach</span> <span>Germany</span></div>"), "T. Gerach");
  assert.equal(parseRefereeFromHtml("<p>Referee: T. Gerach Germany</p>"), "T. Gerach Germany");   // van ban lien: dinh ten nuoc, cardInputsFrom bot tu cuoi khi ghep
  assert.equal(parseRefereeFromHtml("<p>Referee: TBC</p>"), null);
  assert.equal(parseRefereeFromHtml("<p>Khong co gi o day</p>"), null);
  assert.equal(parseRefereeFromHtml(page({ referee: "TBC" })), null);
});

test("refereePaths liet ke duong dan co khoa referee (de soi trang that)", () => {
  const p = refereePaths(page({ a: { refereeName: "A B" }, headToHead: { x: [{ referee: "C D" }] } }));
  assert.deepEqual(p.map((x) => x.path).sort(), ["$.props.pageProps.initialEventData.event.a.refereeName", "$.props.pageProps.initialEventData.event.headToHead.x[0].referee"]);
});

test("Ten trong tai LiveScore ghep duoc ten trong CSV football-data khi la dang 'T. Gerach'", () => {
  assert.equal(sameReferee("T. Gerach", "T Gerach"), true);
  assert.equal(sameReferee("Michael Oliver", "M Oliver"), true);
});

test("makeRefereeOf: tim dung tran roi hoi nguon mot lan (cache); nguon khong ho tro referee -> null", async () => {
  const fx = (id: string): NormFixture => ({ provider: "livescore", providerFixtureId: id, leagueCode: "EPL", season: "2026", kickoffUtc: "2026-12-20T15:00:00.000Z", status: "NS", homeName: "Arsenal", awayName: "Everton", goalsHome: null, goalsAway: null });
  let asked = 0;
  const extra = { fixturesOnDate: async () => [fx("77")], headToHead: async () => null, referee: async (f: NormFixture) => { asked++; return f.providerFixtureId === "77" ? "M Oliver" : null; } };
  const resolve = (n: string) => (n === "Arsenal" ? "arsenal" : n === "Everton" ? "everton" : null);
  const of = makeRefereeOf(extra, "2026", resolve)!;
  assert.equal(await of("arsenal", "everton", "EPL", "2026-12-20T15:00:00.000Z"), "M Oliver");
  assert.equal(await of("arsenal", "everton", "EPL", "2026-12-20T15:00:00.000Z"), "M Oliver");
  assert.equal(asked, 1);
  assert.equal(makeRefereeOf({ fixturesOnDate: async () => [], headToHead: async () => null }, "2026", resolve), null);
});

test("cardInputsFrom: ten co dinh them nuoc ('T. Gerach Germany') van ghep duoc voi 'T Gerach' trong CSV; ten tuyet doi khac thi khong", () => {
  const stats: CardStats = {
    referee: (n) => (sameReferee(n, "T Gerach") ? { yellow: 4.2, red: 0.2, games: 9 } : null),
    fouls: () => ({ avg: 11, games: 10 }),
  };
  const got = cardInputsFrom(stats, "T. Gerach Germany", "bayern-munich", "werder-bremen");
  assert.deepEqual(got, { yellowRefAvg: 4.2, redRefAvg: 0.2, foulsHome: 11, foulsAway: 11 });
  assert.equal(cardInputsFrom(stats, "Anthony Taylor England", "a", "b"), null);
  assert.equal(cardInputsFrom(stats, null, "a", "b"), null);
});

test("Khoi 'Referee' kieu trang lineups that (anh chup): avatar R, ten, nuoc -> khong lay nham chu R", () => {
  const html = "<section><h3>Referee</h3><div><div class=\"avatar\"><span>R</span></div><div><span>T. Gerach</span><span>Germany</span></div></div></section><section><h3>Injuries &amp; Suspensions</h3></section>";
  assert.equal(parseRefereeFromHtml(html), "T. Gerach");
});
