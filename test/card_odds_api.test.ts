import { test } from "node:test";
import assert from "node:assert/strict";
import { CardOddsApi } from "../extra/cardOddsApi.ts";

const soon = new Date(Date.now() + 3600_000).toISOString();
const price = (v: number) => ({ players: { "0": { price: v, active: true } } });
const fx = (p1: number, p2: number) => ({ startTime: soon, participant1Id: p1, participant2Id: p2, bookmakerOdds: { pinnacle: { markets: {
  "1": { outcomes: { "11": price(1.9), "12": price(1.95) } }, "2": { outcomes: { "21": price(1.85), "22": price(2) } } } } } });

test("keo the: nhieu tran chi ton 1 lan goi gop, khong dung The Odds API", async () => {
  const urls: string[] = [];
  const f = (async (u: string) => {
    urls.push(u);
    const body = u.includes("odds-by-tournaments") ? [fx(1, 2), fx(3, 4)]
      : u.includes("participants") ? { 1: "Arsenal FC", 2: "Chelsea", 3: "Real Madrid", 4: "Sevilla" }
      : [{ marketId: 1, marketName: "Total Cards", handicap: 4.5, outcomes: [{ outcomeId: 11, outcomeName: "Over" }, { outcomeId: 12, outcomeName: "Under" }] },
         { marketId: 2, marketName: "Asian Handicap Bookings", handicap: -0.5, outcomes: [{ outcomeId: 21, outcomeName: "1" }, { outcomeId: 22, outcomeName: "2" }] }];
    return new Response(JSON.stringify(body));
  }) as typeof fetch;
  const api = new CardOddsApi("oa", "op", f, 0);
  api.prepare(["EPL", "LALIGA"]);
  const a = await api.forMatch({ league: "EPL", home: ["Arsenal"], away: ["Chelsea"] });
  const b = await api.forMatch({ league: "LALIGA", home: ["Real Madrid"], away: ["Sevilla"] });
  assert.deepEqual(a.main, { line: 4.5, a: 1.9, b: 1.95 });
  assert.deepEqual(b.hcp, { line: -0.5, a: 1.85, b: 2 });
  assert.equal(api.opRequests, 3);
  assert.ok(urls.every((u) => !u.includes("the-odds-api")));
});
