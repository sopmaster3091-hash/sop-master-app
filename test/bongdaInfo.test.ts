import { test } from "node:test";
import assert from "node:assert/strict";
import { BongdaInfo, bongdaUrls, oddsUrlFromLink, parseAsianLine, parseBongdaInfoHtml } from "../src/providers/bongdaInfo.ts";
import { DEFAULT_LEAGUES } from "../src/leagues.ts";
import { matchEvents } from "../src/providers/freeSources.ts";

// Rut gon tu HTML THAT (log kiem-tra-nguon 14/12/2026): showtime thang tinh tu 0, 2 dong moi tran (tr_N, tr2_N).
const row = (n: number, d: string, h: string, a: string, o1: string, o2: string, id: number) => `<tr align="center" id='tr_${n}' sp="0" name='1' class='dataItem oods-bg2' height='18' leagueID="1"> <td rowspan="2" class="black-down f-white"><a target=Blank>X D1</a></td> <td rowspan="2" class="en"><script>showtime(${d})</script></td> <td rowspan="2" class="team"><a href='/team/summary/1' target="_blank">${h}</a></td> ${o1.split(" ").map((x) => `<td class="en" name='oddsData' data-o='${x}' data-e='1'><script>document.write(oTool.changePL(_oddsType,${x}, true))</script> </td>`).join(" ")} <td class=en>62.29%</td><td class=en>86.58%</td> <td rowspan="2" class="team"><a href='/team/summary/2' target="_blank">${a}</a></td> <td rowspan="2" class="gocheck" align="left"><a href='https://bongdainfox.tv/match/1x2-${id}/' target="_blank">Xem them</a>(1)</td> </tr> <tr align="center" id="tr2_${n}" class="dataItem oods-bg2" height="18" leagueid="1"> ${o2.split(" ").map((x) => `<td class="oods-c-bg1 en" name="oddsData" data-o="${x}" data-e="1"> <script>document.write(oTool.changePL(_oddsType,${x}, true))</script> </td>`).join(" ")} </tr>`;
const HTML = row(1, "2026,11,14,00,00,00", "Antigua GFC", "Xelaju MC", "1.39 3.94 5.5", "1.47 3.56 5.2", 3121083) + row(2, "2026,11,14,19,30,00", "Arsenal", "Chelsea &amp; Co", "1.85 3.60 4.20", "1.90 3.50 4.00", 3121084) + row(3, "2026,11,14,20,00,00", "No", "Odds", "- - -", "- - -", 3121085);

test("BongdaInfo: doc 2 dong/tran, thang showtime tu 0, doi mui gio, bo tran khong co 1X2", () => {
  const ev = parseBongdaInfoHtml(HTML, 0);
  assert.deepEqual(ev.map((e) => [e.id, e.homeName, e.awayName, e.kickoffUtc]), [["bdi:3121083", "Antigua GFC", "Xelaju MC", "2026-12-14T00:00:00.000Z"], ["bdi:3121084", "Arsenal", "Chelsea & Co", "2026-12-14T19:30:00.000Z"]]);
  assert.deepEqual(ev[0].books[0].x12, { home: 1.47, draw: 3.56, away: 5.2 }, "lay dong cuoi");
  assert.equal(parseBongdaInfoHtml(HTML, 7)[1].kickoffUtc, "2026-12-14T12:30:00.000Z");
  assert.deepEqual(parseBongdaInfoHtml("<html>doi bo cuc</html>", 0), []);
});

test("BongdaInfo: ghep duoc voi tran LiveScore qua matchEvents; loc ngay UTC; chi tai trang 1 lan", async () => {
  let calls = 0;
  const feed = new BongdaInfo((async () => { calls++; return new Response(HTML); }) as typeof fetch, undefined, async () => {});
  const day = (await feed.eventsOnUtcDate("EPL", "2026-12-14")); await feed.eventsOnUtcDate("C1", "2026-12-14");
  assert.equal(day.length, 2); assert.equal(calls, 1); assert.equal((await feed.eventsOnUtcDate("EPL", "2026-12-15")).length, 0);
  const fx = [{ provider: "livescore", providerFixtureId: "1", leagueCode: "EPL", season: "2026", kickoffUtc: "2026-12-14T19:30:00Z", status: "NS", homeName: "Arsenal", awayName: "Chelsea & Co", goalsHome: null, goalsAway: null }] as never;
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

test("ghep ten qua bang team_aliases (ten tho duoc chuan hoa): RCD Espanyol de Barcelona -> espanyol, khong bi keo sang FC Barcelona", async () => {
  const { ClubMatcher } = await import("../src/clubMatch.ts");
  const clubs = [{ club_id: "espanyol", club_name: "Espanyol", competition_tags: ["LALIGA"] }, { club_id: "barcelona", club_name: "Barcelona", competition_tags: ["LALIGA", "C1"] }] as never;
  assert.equal(new ClubMatcher(clubs, {}).match("RCD Espanyol de Barcelona", "LALIGA"), null, "chua co alias thi khong doan");
  assert.equal(new ClubMatcher(clubs, { "RCD Espanyol de Barcelona": "espanyol" }).match("RCD Espanyol de Barcelona", "LALIGA"), "espanyol");
});

test("bongdaUrls: bien cau hinh, nhieu ten mien, thieu duong dan thi them /ty-le-chau-au/", () => {
  assert.deepEqual(bongdaUrls({}), ["https://bongdainfox.tv/ty-le-chau-au/"]);
  assert.deepEqual(bongdaUrls({ BONGDAINFO_URL: "https://moi.tv" }), ["https://moi.tv/ty-le-chau-au/"]);
  assert.deepEqual(bongdaUrls({ BONGDAINFO_URLS: "a.tv, https://b.tv/ty-le-chau-au/ ,a.tv", BONGDAINFO_URL: "https://c.tv/" }), ["https://a.tv/ty-le-chau-au/", "https://b.tv/ty-le-chau-au/", "https://c.tv/ty-le-chau-au/"]);
});

test("BongdaInfo: doc leagueID, nhan giai va link chi tiet that tu hang; odd- thay cho 1x2-", () => {
  const ev = parseBongdaInfoHtml(HTML, 0)[0];
  assert.equal(ev.leagueId, "1"); assert.equal(ev.leagueLabel, "X D1"); assert.equal(ev.detailUrl, "https://bongdainfox.tv/match/1x2-3121083/");
  assert.equal(oddsUrlFromLink("https://ten-moi.tv/match/1x2-3121083/"), "https://ten-moi.tv/match/odd-3121083/");
});

test("BongdaInfo: ten mien dau hong -> thu ten mien sau; chi tiet di theo ten mien cua link that", async () => {
  const seen: string[] = [];
  const f = (async (u: string) => { seen.push(String(u)); if (String(u).startsWith("https://cu.tv")) return new Response("", { status: 403 }); return new Response(HTML.replaceAll("bongdainfox.tv", "moi.tv")); }) as typeof fetch;
  const feed = new BongdaInfo(f, ["https://cu.tv/ty-le-chau-au/", "https://moi.tv/ty-le-chau-au/"], async () => {});
  const day = await feed.eventsOnUtcDate("EPL", "2026-12-14");
  assert.equal(day.length, 2);
  await feed.detail(day[0]);
  assert.ok(seen.includes("https://moi.tv/match/odd-3121083/"), `phai goi link that: ${seen.join(" ")}`);
  assert.ok(!seen.some((u) => u.startsWith("https://cu.tv/match")), "khong ghep ten mien cu");
});

test("BongdaInfo: moi ten mien deu hong / khong ra tran nao -> ProviderError ghi ro tung ten mien", async () => {
  const feed = new BongdaInfo((async (u: string) => String(u).includes("a.tv") ? new Response("", { status: 403 }) : new Response("<html>doi bo cuc</html>")) as typeof fetch, ["https://a.tv/x/", "https://b.tv/x/"], async () => {});
  await assert.rejects(feed.eventsOnUtcDate("EPL", "2026-12-14"), (e: Error) => /a\.tv: .*bongdainfo 403/.test(e.message) && /b\.tv: .*khong doc ra tran nao/.test(e.message));
});
