import { test } from "node:test";
import assert from "node:assert/strict";
import { FreeSources } from "../src/providers/freeSources.ts";
import { ProviderError } from "../src/providers/types.ts";
import { buildConsensus, sameSources } from "../src/pipeline/oddsAnalysis.ts";
import type { BookOdds } from "../src/providers/types.ts";

const KO = "2026-12-27T15:00:00Z";
const full = (name: string): BookOdds => ({ name, x12: { home: 2, draw: 3.3, away: 3.6 }, ah: [{ line: -0.25, home: 1.9, away: 1.95 }], ou: [{ line: 2.5, over: 1.9, under: 1.95 }] });
const noOu = (name: string): BookOdds => ({ name, x12: { home: 2, draw: 3.3, away: 3.6 }, ah: [{ line: -0.25, home: 1.9, away: 1.95 }], ou: [] });
const ev = (id: string, books: BookOdds[]) => ({ id, kickoffUtc: KO, homeName: "Arsenal", awayName: "Chelsea", books });
const ls = { known: () => ({ providerFixtureId: "f1", leagueCode: "EPL", kickoffUtc: KO, homeName: "Arsenal", awayName: "Chelsea" }), quota: () => ({ used: 0 }) };
const espn = (books: BookOdds[]) => ({ name: "ESPN", used: 0, eventsOnUtcDate: async () => [ev("e1", books)] });
const feed = (books: BookOdds[] | Error) => ({ name: "BongdaInfo", eventsOnUtcDate: async () => { if (books instanceof Error) throw books; return [ev("b1", books)]; } });
const make = (e: BookOdds[], x: BookOdds[] | Error, primary = true) => new FreeSources(ls as never, espn(e) as never, [feed(x)] as never, Date.now, primary);
const names = (b: BookOdds[]) => b.map((x) => x.name).sort();

test("nguon kèo GD2: BongdaInfo du 1X2+chap+tai/xiu thi chi dung BongdaInfo, bo ESPN", async () => {
  assert.deepEqual(names(await make([full("DraftKings")], [full("BongdaInfo")]).oddsForFixture("f1")), ["BongdaInfo"]);
});
test("BongdaInfo thieu tai/xiu thi lui ve gop nhu cu; BongdaInfo loi hoac tat thi chi con ESPN", async () => {
  assert.deepEqual(names(await make([full("DraftKings")], [noOu("BongdaInfo")]).oddsForFixture("f1")), ["BongdaInfo", "DraftKings"]);
  assert.deepEqual(names(await make([full("DraftKings")], new ProviderError("bongdainfo", "shape", "x")).oddsForFixture("f1")), ["DraftKings"]);
  assert.deepEqual(names(await make([full("DraftKings")], [full("BongdaInfo")], false).oddsForFixture("f1")), ["BongdaInfo", "DraftKings"]);
});
test("ten nha cai duoc ghi vao consensus; khac nguon giua hai moc thi khong so cua so", () => {
  assert.deepEqual(buildConsensus([full("DraftKings")]).names, ["DraftKings"]);
  assert.equal(sameSources(["DraftKings"], ["BongdaInfo"]), false);
  assert.equal(sameSources(["BongdaInfo"], ["BongdaInfo"]), true);
  assert.equal(sameSources(null, ["BongdaInfo"]), true);
});
