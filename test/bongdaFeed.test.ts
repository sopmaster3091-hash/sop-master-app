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
