import { test } from "node:test";
import assert from "node:assert/strict";
import { BongdaInfo, parseAsianLine, parseBongdaInfoHtml } from "../src/providers/bongdaInfo.ts";
import { DEFAULT_LEAGUES } from "../src/leagues.ts";
import { matchEvents } from "../src/providers/freeSources.ts";

// HTML GIA LAP theo bo cuc du doan (chua phai HTML that): kiem tra logic doc, khong chung minh khop trang that.
const HTML = `<table><tr><td>14/12 19:30</td><td>Arsenal</td><td>Chelsea</td><td name='oddsData'>1.85 3.60 4.20</td><td name='oddsData'>1.90 3.50 4.00</td></tr>
<tr><td>14/12 22:00</td><td>Lyon</td><td>Lille</td><td name="oddsData">2.10 3.30 3.40</td></tr>
<tr><td>14/12 22:00</td><td>X</td><td>Y</td><td name='oddsData'>-</td></tr></table>`;

test("BongdaInfo: doc dong, doi GMT+7 sang UTC, bo dong khong co keo", () => {
  const ev = parseBongdaInfoHtml(HTML, 2026);
  assert.deepEqual(ev.map((e) => [e.homeName, e.awayName, e.kickoffUtc]), [["Arsenal", "Chelsea", "2026-12-14T12:30:00.000Z"], ["Lyon", "Lille", "2026-12-14T15:00:00.000Z"]]);
  assert.deepEqual(ev[0].books[0].x12, { home: 1.85, draw: 3.6, away: 4.2 });
  assert.deepEqual(parseBongdaInfoHtml("<html>doi bo cuc</html>", 2026), []);
});

test("BongdaInfo: ghep duoc voi tran LiveScore qua matchEvents; loc ngay UTC; chi tai trang 1 lan", async () => {
  let calls = 0;
  const feed = new BongdaInfo((async () => { calls++; return new Response(HTML); }) as typeof fetch, undefined, async () => {});
  const day = (await feed.eventsOnUtcDate("EPL", "2026-12-14")); await feed.eventsOnUtcDate("C1", "2026-12-14");
  assert.equal(day.length, 2); assert.equal(calls, 1); assert.equal((await feed.eventsOnUtcDate("EPL", "2026-12-15")).length, 0);
  const fx = [{ provider: "livescore", providerFixtureId: "1", leagueCode: "EPL", season: "2026", kickoffUtc: "2026-12-14T12:30:00Z", status: "NS", homeName: "Arsenal", awayName: "Chelsea", goalsHome: null, goalsAway: null }] as never;
  assert.equal(matchEvents(fx, day).size, 1);
});

test("BongdaInfo: loi mang -> ProviderError (cong khac van chay)", async () => {
  const feed = new BongdaInfo((async () => new Response("", { status: 403 })) as typeof fetch, undefined, async () => {});
  await assert.rejects(feed.eventsOnUtcDate("EPL", "2026-12-14"), /bongdainfo 403/);
});

test("so chap chau A: 0/0.5 la 0.25, -0.5/1 la -0.75", () => {
  assert.equal(parseAsianLine("0"), 0); assert.equal(parseAsianLine("0/0.5"), 0.25); assert.equal(parseAsianLine("-0.5/1"), -0.75); assert.equal(parseAsianLine("abc"), null);
});

test("mac dinh 8 giai: 5 VDQG + C1, C2, C3", () => {
  assert.deepEqual(DEFAULT_LEAGUES.split(","), ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "C1", "C2", "C3"]);
});
