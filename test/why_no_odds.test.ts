import { test } from "node:test";
import assert from "node:assert/strict";
import { BongdaInfo } from "../src/providers/bongdaInfo.ts";

const KO = "2026-12-26T20:00:00.000Z";
const feed = (matches: string) => `var A=[],B=[],C=[];B[0]=["36","EPL","Premier League"];${matches}`;
const match = (i: number, id: string, h: string, a: string) => `A[${i}]=["${id}",0,"","","${h}","${a}","2026,11,26,20,0,0","",0];`;
const OTHER = match(0, "1", "Hull City", "Liverpool"), MC = match(1, "2", "Newcastle United", "Manchester City");
const ODDS = "1!0.83,1.25,1.07,0.83,1.25,1.07!5.5,4.4,1.43,5.5,4.4,1.43!";
function src(js: string, odds: string): BongdaInfo {
  const bd = new BongdaInfo((async (u: string | URL | Request) => new Response(String(u).includes("runOddsData") ? odds : js)) as typeof fetch);
  bd.useFeed = true;
  return bd;
}
const why = (bd: BongdaInfo) => bd.diagnose("Newcastle United", "Manchester City", KO);

test("thieu keo: nguon chua co tran", async () => assert.match(await why(src(feed(OTHER), ODDS)), /CHUA CO TRAN/));
test("thieu keo: Sbobet chua co dong keo", async () => assert.match(await why(src(feed(OTHER + MC), ODDS)), /SBOBET CHUA CO KEO/));
test("thieu keo: lech ten", async () => assert.match(await why(src(feed(OTHER + match(1, "2", "Newcastle United", "Citizens")), ODDS)), /LECH TEN/));
test("thieu keo: so keo hong", async () => assert.match(await why(src(feed(OTHER + MC), `${ODDS}$2!,,!,,!0,0,0`)), /KHONG DOC DUOC|SBOBET CHUA/));
