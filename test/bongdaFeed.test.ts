import { test } from "node:test";
import assert from "node:assert/strict";
import { evalBfFeed, parseRunOddsData } from "../src/providers/bongdaFeed.ts";

const JS = `var matchcount=2,sclasscount=2;var A=Array(3),B=Array(3);
B[1]=[1,"C1","UEFA Champions League","#000",1,"","", "","Cup C1"];B[2]=[2,"ENG PR","Anh Premier League","#111",1];
A[1]=[3001,1,"x","y","Porto","Sporting","2026,11,9,3,0,0","",0,0,0];A[2]=[3002,2,"x","y","<font>Arsenal</font>","Chelsea","2026,11,9,19,30,0","",0];`;
test("bongdaFeed: doc A/B tu file bf_*.js", () => {
  const f = evalBfFeed(JS)!;
  assert.equal(f.matches.length, 2);
  assert.deepEqual(f.matches[1], { id: "3002", leagueIndex: 2, home: "Arsenal", away: "Chelsea", time: "2026,11,9,19,30,0", state: "0" });
  assert.equal(f.leagues[0].name, "UEFA Champions League");
  assert.equal(evalBfFeed("loi cu phap {{"), null);
});
test("bongdaFeed: runOddsData", () => {
  const m = parseRunOddsData("3001!0.9,-0.5,0.95,0.88,-0.75,1.02,,,!2.1,3.3,3.4,2.0,3.4,3.6,,,!0.9,2.5,0.9,1,2.75,0.85,,,$3002!,,,,,,,,");
  assert.deepEqual(m.get("3001")!.ah, { first: [0.9, -0.5, 0.95], live: [0.88, -0.75, 1.02] });
  assert.deepEqual(m.get("3001")!.x12!.live, [2, 3.4, 3.6]);
  assert.equal(m.get("3002")!.ah, null);
});
test("bongdaFeed: file goi ham la cua trang sau khi gan A/B van doc duoc; gio dang chuoi", () => {
  const f = evalBfFeed("var A=Array(2);var B=Array(2);var matchcount=1;B[1]=[9,'C1','UEFA Champions League'];A[1]=[1,1,2,3,'a','b','2026-12-13 10:00:00','',-1,2,0,,,'x'];hamKhongCo();")!;
  assert.equal(f.matches[0].time, "2026-12-13 10:00:00");
  assert.equal(f.leagues[0].name, "UEFA Champions League");
  assert.ok(f.err);
});
import { bookFromRunOdds, feedTimeToIso, feedToEvents, loadFeedEvents } from "../src/providers/bongdaFeed.ts";
import { BongdaInfo } from "../src/providers/bongdaInfo.ts";
import { cupOfLabel } from "../src/pipeline/baseline.ts";

// Dong that tu log kiem-tra-nguon 14/12/2026 (runOddsData tran 3062944): chap [dau 0.86 0.25 0.90][hien tai 0.94 0.5 0.90], 1X2, tai/xiu.
const RUN = "3062944!0.86,0.25,0.90,0.94,0.5,0.90,1.03,0.25,0.81!2.05,3.15,2.89,1.93,3.19,3.45,2.39,2.35,3.59!0.96,2.75,0.80,0.80,2.5,1.02,0.92,1.25,0.90";
test("bongdaFeed: kèo -> BookOdds (HK +1, chap am = nha chap)", () => {
  const b = bookFromRunOdds(parseRunOddsData(RUN).get("3062944"))!;
  assert.deepEqual(b.ah, [{ line: -0.5, home: 1.94, away: 1.9 }]);
  assert.deepEqual(b.ou, [{ line: 2.5, over: 1.8, under: 2.02 }]);
  assert.deepEqual(b.x12, { home: 1.93, draw: 3.19, away: 3.45 });
  assert.equal(bookFromRunOdds(undefined), null);
});
test("bongdaFeed: gio chuoi", () => {
  assert.equal(feedTimeToIso("2026-12-13 13:00:00"), "2026-12-13T13:00:00.000Z");
  assert.equal(feedTimeToIso("2026,11,13,13,0,0", 7), "2026-12-13T06:00:00.000Z");
  assert.equal(feedTimeToIso("rac"), null);
});
const FEEDJS = `var A=Array(3),B=Array(3),C=Array(1);var matchcount=2;B[1]=[9,'UCL','UEFA Champions League','#000',1];B[2]=[8,'ENG PR','England Premier League','#111',1];
A[1]=[3062944,1,1,2,'Porto','Sporting','2026-12-16 20:00:00','',0,0,0];A[2]=[3999999,2,1,2,'Arsenal','Chelsea','2026-12-16 19:30:00','',0];ShowBf();`;
test("bongdaFeed: ghep tran + kèo, giu giai de nhan C1; tran khong co kèo bi bo", () => {
  const f = evalBfFeed(FEEDJS)!;
  const ev = feedToEvents(f, parseRunOddsData(RUN));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].id, "bdf:3062944"); assert.equal(ev[0].kickoffUtc, "2026-12-16T20:00:00.000Z");
  assert.equal(cupOfLabel(ev[0].leagueLabel), "C1"); assert.equal(ev[0].leagueId, "9");
});
test("BongdaInfo: useFeed doc feed truoc; feed hong thi roi ve HTML", async () => {
  const urls: string[] = [];
  const ok: typeof fetch = (async (u: string) => { urls.push(String(u)); const t = String(u).includes("runOddsData") ? RUN : FEEDJS; return new Response(t, { status: 200 }); }) as never;
  const b = new BongdaInfo(ok, "https://bongdainfox.tv/ty-le-chau-au/"); b.useFeed = true;
  const ev = await b.eventsOnUtcDate("C1", "2026-12-16");
  assert.deepEqual(ev.map((e) => e.homeName), ["Porto"]); assert.ok(urls.some((u) => u.includes("bf_vn1_nt.js")));
  const bad: typeof fetch = (async () => new Response("<html>khong co tran</html>", { status: 200 })) as never;
  const b2 = new BongdaInfo(bad, "https://bongdainfox.tv/ty-le-chau-au/", async () => {}); b2.useFeed = true;
  await assert.rejects(() => b2.eventsOnUtcDate("C1", "2026-12-16"), /feed/);
  void loadFeedEvents;
});
