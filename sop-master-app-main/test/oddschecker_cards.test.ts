// Du lieu: test/fixtures/* la HTML THAT do nguoi dung luu tu trinh duyet (oddschecker, tran Brighton v Ipswich 12/2026 va danh sach giai Premier League), chi cat bot svg/style.
// Phan dieu khien trinh duyet (oddscheckerBrowser.ts) khong test duoc o day (can trang that).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eventsFromHtml, findEvent, oddsToDecimal, OcBlocked, OddscheckerCards, parseCardsHtml, parseSelection, pickCardLines, slugMatches } from "../extra/oddscheckerCards.ts";
import type { OcPages, ParsedCards } from "../extra/oddscheckerCards.ts";
import { runBaseline } from "../src/pipeline/baseline.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { EloTable } from "../src/pipeline/elo.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";

const fx = (n: string): string => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const CARDS = fx("oddschecker_total_cards_section.html");
const LINKS = fx("oddschecker_premier_league_links.html");
const PL = "football/english/premier-league";

test("oddsToDecimal / parseSelection", () => {
  assert.equal(oddsToDecimal("13/8"), 2.625); assert.equal(oddsToDecimal("EVS"), 2); assert.equal(oddsToDecimal("1.83"), 1.83);
  assert.equal(oddsToDecimal("1/ 1000"), 1.001, "oddschecker viet '1/ 1000' co dau cach");
  assert.equal(oddsToDecimal(""), null); assert.equal(oddsToDecimal("SP"), null); assert.equal(oddsToDecimal("0.9"), null);
  assert.deepEqual(parseSelection("Over 3.5"), { side: "over", line: 3.5 });
  assert.deepEqual(parseSelection("Under 4.5 Cards"), { side: "under", line: 4.5 });
  assert.equal(parseSelection("Exactly 4"), null); assert.equal(parseSelection("Over 0"), null);
});

test("parseCardsHtml tren HTML that: 19 nha cai o Over 3.5, ten nha cai, gia phan so -> thap phan", () => {
  const p = parseCardsHtml(CARDS);
  assert.deepEqual(p.problems, []); assert.equal(p.marketId, "3589684256");
  assert.equal(p.books.size, 19, "man hinh hien 'See All Odds (19)' cho Over 3.5");
  assert.equal([...p.books.values()].filter((b) => b.get(3.5)?.over !== undefined).length, 19);
  assert.equal(p.bookNames.get("B3"), "Bet365"); assert.equal(p.bookNames.get("WH"), "William Hill");
  assert.deepEqual(p.books.get("B3")!.get(3.5), { over: 1.727, under: 2 });          // 8/11 va 1/1 trong trang that
  assert.deepEqual(p.books.get("WH")!.get(4.5), { over: 2.45, under: 1.5 });         // 29/20 va 1/2
  assert.deepEqual(p.books.get("WH")!.get(9.5), { over: 51, under: 1.002 });         // "1/ 1000" khong lam hong dong
  assert.equal(p.books.get("WH")!.size, 10);
});

test("parseCardsHtml: khong co thi truong / chua mo bang nha cai -> bao ro, khong doan", () => {
  assert.match(parseCardsHtml("<html><body>khong co gi</body></html>").problems[0], /khong thay thi truong 'Total Cards'/);
  const noGrid = CARDS.slice(0, CARDS.indexOf('<section class="_GridBackground'));   // chi con phan tieu de + gia tot nhat
  assert.match(parseCardsHtml(noGrid).problems[0], /chua mo bang nha cai/);
  const threeWay = CARDS.replace(/>Total Cards</g, ">Total Cards 3-Way<");
  assert.match(parseCardsHtml(threeWay).problems[0], /khong thay thi truong 'Total Cards'/, "khong nham voi 'Total Cards 3-Way'");
});

test("pickCardLines tren du lieu that: cung mot nha cai, bien 0.97..1.12, dong chinh can bang nhat; ma uu tien thang", () => {
  const p = parseCardsHtml(CARDS);
  const b3 = pickCardLines(p, ["B3"])!;
  assert.equal(b3.bookmakerCode, "B3"); assert.equal(b3.bookmaker, "oddschecker:Bet365");
  assert.deepEqual([b3.main!.line, b3.main!.a, b3.main!.b], [3.5, 1.727, 2]);
  const dflt = pickCardLines(p)!;   // khong chi dinh: nha cai nhieu dong hop le nhat
  assert.equal(dflt.bookmakerCode, "WH"); assert.equal(dflt.main!.line, 3.5);
  assert.ok(dflt.lines.every((l) => l.kind === "CARD" && l.market === "OU" && 1 / l.a + 1 / l.b >= 0.97 && 1 / l.a + 1 / l.b <= 1.12));
  const odd: ParsedCards = { books: new Map([["X", new Map([[3.5, { over: 1.1, under: 1.1 }], [4.5, { over: 2 }]])]]), bookNames: new Map(), marketId: null, problems: [] };
  assert.equal(pickCardLines(odd), null, "bien 1.82 va thieu cua: bo, khong dien thay");
});

test("eventsFromHtml / findEvent tren link that: ghep theo token cua CA HAI doi, nha truoc khach, mo ho thi bo", () => {
  const ev = eventsFromHtml(LINKS, PL);
  assert.equal(ev.length, 20);
  assert.equal(findEvent(ev, { home: ["Aston Villa"], away: ["Leeds United", "Leeds"] })?.base, `${PL}/aston-villa-v-leeds`);
  assert.equal(findEvent(ev, { home: ["Manchester United", "Man Utd"], away: ["Nottingham Forest"] })?.homeSlug, "man-utd");
  assert.equal(findEvent(ev, { home: ["Manchester United"], away: ["Nottingham Forest"] }), null, "khong co alias 'Man Utd' -> khong doan");
  assert.equal(findEvent(ev, { home: ["Leeds"], away: ["Aston Villa"] }), null, "dao nha/khach khong khop");
  assert.ok(slugMatches("newcastle", ["Newcastle United"])); assert.ok(!slugMatches("man", ["Manchester City"]));
});

const pages = (over: Partial<OcPages> = {}, log: string[] = []): OcPages => ({
  hubHtml: async (p) => { log.push("hub:" + p); return LINKS; },
  cardsHtml: async (b) => { log.push("cards:" + b); return CARDS; },
  ...over,
});

test("OddscheckerCards.forMatch: tai trang giai 1 lan/giai, mo trang tran, doc the; khong thay tran -> why, khong nem", async () => {
  const log: string[] = [];
  const oc = new OddscheckerCards(pages({}, log), { prefer: ["B3"] });
  const r = await oc.forMatch({ league: "EPL", home: ["Aston Villa"], away: ["Leeds United"] });
  assert.deepEqual([r.main?.line, r.main?.a, r.main?.b, r.bookmaker], [3.5, 1.727, 2, "oddschecker:Bet365"]);
  assert.equal(r.url, "https://www.oddschecker.com/football/english/premier-league/aston-villa-v-leeds/winner");
  const miss = await oc.forMatch({ league: "EPL", home: ["Chelsea"], away: ["Wolves"] });
  assert.equal(miss.main, null); assert.match(miss.why[0], /khong tim thay tran/);
  assert.equal((await oc.forMatch({ league: "EPL", home: ["Fulham"], away: ["Brighton"] })).main?.line, 3.5);
  assert.equal(log.filter((x) => x.startsWith("hub:")).length, 1);
  assert.deepEqual(log.filter((x) => x.startsWith("cards:")), [`cards:${PL}/aston-villa-v-leeds`, `cards:${PL}/fulham-v-brighton`]);
  assert.match((await oc.forMatch({ league: "XXX", home: ["a"], away: ["b"] })).why[0], /chua biet duong dan/);
});

test("OddscheckerCards: bi chan -> ngung cho cac tran sau; het ngan sach thoi gian -> ngung; loi parser -> why", async () => {
  const log: string[] = [];
  const oc = new OddscheckerCards(pages({ cardsHtml: async () => { log.push("x"); throw new OcBlocked("oddschecker chan (HTTP 403)"); } }));
  const a = await oc.forMatch({ league: "EPL", home: ["Aston Villa"], away: ["Leeds"] });
  const b = await oc.forMatch({ league: "EPL", home: ["Fulham"], away: ["Brighton"] });
  assert.match(a.why[0], /chan/); assert.match(b.why[0], /chan/); assert.equal(log.length, 1); assert.ok(oc.blocked);

  let t = 0;
  const lim = new OddscheckerCards(pages(), { budgetMs: 1000, now: () => t });
  assert.ok((await lim.forMatch({ league: "EPL", home: ["Aston Villa"], away: ["Leeds"] })).main);
  t = 1500;
  assert.match((await lim.forMatch({ league: "EPL", home: ["Fulham"], away: ["Brighton"] })).why[0], /het ngan sach/);

  const empty = new OddscheckerCards(pages({ cardsHtml: async () => "<html></html>" }));
  assert.match((await empty.forMatch({ league: "EPL", home: ["Aston Villa"], away: ["Leeds"] })).why[0], /khong thay thi truong/);
});

const NOW = new Date("2026-12-05T23:00:00Z");
const upcoming = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
const fdFetch = (map: Record<string, unknown[]>): typeof fetch => (async (url: string) => new Response(JSON.stringify({ matches: map[/competitions\/(\w+)\//.exec(String(url))?.[1] ?? ""] ?? [] }), { status: 200 })) as never;
const elo = new EloTable({ asOf: "x", clubs: [["ENG", "Arsenal", 2000], ["ENG", "Everton", 1600]] });

test("GD1: ghi dong the chinh vao match_side_markets (card_ou_line/over/under) va bao cao; thieu keo thi bao ly do, khong ghi", async () => {
  const run = async (cardOdds: never) => {
    const repo = new MemoryRepo(CLUBS) as MemoryRepo & { side: Record<string, unknown>[]; upsertSideForm?: (r: Record<string, unknown>[]) => Promise<void> };
    repo.side = []; repo.upsertSideForm = async (rows) => { repo.side.push(...rows); };
    const rep = await runBaseline({ repo, providers: [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), ...upcoming] }))], now: NOW, leagues: ["EPL"], season: "2026", elo, cardOdds } as never);
    return { repo, rep };
  };
  const ok = await run((async (m: { home: string[]; away: string[] }) => {
    assert.ok(m.home.includes("Arsenal") && m.away.includes("Everton"));
    return { lines: [], main: { line: 4.5, a: 1.9, b: 1.9 }, bookmaker: "oddschecker:B3", url: "u", why: [] };
  }) as never);
  assert.deepEqual(ok.repo.side.find((r) => "card_ou_line" in r), { match_id: "20261206_EPL_arsenal_everton", card_ou_line: 4.5, card_odds_over: 1.9, card_odds_under: 1.9 });
  assert.deepEqual([ok.rep.cardOdds?.written, ok.rep.cardOdds?.missing], [1, 0]);

  const none = await run((async () => ({ lines: [], main: null, bookmaker: null, url: null, why: ["oddschecker chan"] })) as never);
  assert.ok(!none.repo.side.some((r) => "card_ou_line" in r));
  assert.deepEqual([none.rep.cardOdds?.written, none.rep.cardOdds?.missing, none.rep.cardOdds?.reasons[0].why], [0, 1, "oddschecker chan"]);

  const boom = await run((async () => { throw new Error("mang loi"); }) as never);
  assert.equal(boom.rep.cardOdds?.missing, 1); assert.equal(boom.rep.baselines, 1, "loi nguon khong lam hong GD1");
});
