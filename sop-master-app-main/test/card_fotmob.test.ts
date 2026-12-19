import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFotmobMatchCards } from "../scripts/step1-fetch-raw-xg-fotmob.ts";
import { loadCardRisk } from "../src/pipeline/cardRisk.ts";
import type { FdMatch } from "../src/providers/footballDataCsv.ts";

const props = (stats: unknown[], referee: unknown = { text: "Luca Pairetto" }) => ({
  content: { matchFacts: { infoBox: { Referee: referee } }, stats: { Periods: { All: { stats: [{ title: "Discipline", stats }] } } } },
});
const disc = [
  { key: "fouls", title: "Fouls committed", stats: [11, 14] },
  { key: "yellow_cards", title: "Yellow cards", stats: [2, 3] },
];

test("parseFotmobMatchCards: pham loi, the vang, trong tai; khong co muc the do = 0", () => {
  assert.deepEqual(parseFotmobMatchCards(props(disc)), { referee: "Luca Pairetto", hf: 11, af: 14, hy: 2, ay: 3, hr: 0, ar: 0 });
  const r = parseFotmobMatchCards(props([...disc, { key: "red_cards", title: "Red cards", stats: ["1", "0"] }]));
  assert.equal(r?.hr, 1);
});
test("parseFotmobMatchCards: thieu pham loi/the vang thi null; thieu trong tai thi referee null", () => {
  assert.equal(parseFotmobMatchCards(props([disc[0]])), null);
  assert.equal(parseFotmobMatchCards({}), null);
  assert.equal(parseFotmobMatchCards(props(disc, {}))?.referee, null);
});

const row = (i: number, referee: string | null): FdMatch & { league: string } =>
  ({ league: "SERIE_A", date: `2026-11-${String(i + 1).padStart(2, "0")}`, home: "aa", away: "bb", referee, hf: 12, af: 10, hy: 3, ay: 2, hr: 0, ar: 1 });

test("loadCardRisk dung history (FotMob) cho giai co dong, khong tai CSV", async () => {
  const logs: string[] = [];
  let fetched = 0;
  const fn = await loadCardRisk({
    leagues: ["SERIE_A"], season: "2026", now: new Date("2026-12-18T00:00:00Z"), resolve: (n) => n,
    history: Array.from({ length: 6 }, (_, i) => row(i, "Luca Pairetto")),
    refereeOf: async () => "Luca Pairetto", fetchImpl: (async () => { fetched++; return new Response("", { status: 404 }); }) as typeof fetch, log: (s) => logs.push(s),
  });
  assert.ok(fn);
  assert.equal(fetched, 0);
  assert.match(logs.join("\n"), /SERIE_A: 6 tran FotMob, 6 co trong tai/);
  const inp = await fn!("aa", "bb", "SERIE_A", "2026-12-19T17:30:00Z");
  assert.ok(inp, "du 5+ tran trong tai va 5+ tran moi doi -> co dau vao CCRI");
  assert.equal(await fn!("aa", "bb", "LALIGA", "2026-12-19T17:30:00Z"), null);
});
