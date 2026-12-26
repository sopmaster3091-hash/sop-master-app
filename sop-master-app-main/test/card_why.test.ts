import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFdCsv } from "../src/providers/footballDataCsv.ts";
import { buildCardStats, cardInputsWhy } from "../src/pipeline/cardRisk.ts";

const CSV = `Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,Referee,HS,AS,HF,AF,HC,AC,HY,AY,HR,AR
E0,10/08/2026,20:00,Arsenal,Everton,2,0,H,M Oliver,10,5,10,12,6,3,1,2,0,0
E0,24/08/2026,15:00,Everton,Arsenal,0,2,A,M Oliver,7,12,9,8,3,7,3,4,1,0
E0,07/09/2026,15:00,Arsenal,Everton,0,0,D,M Oliver,5,9,15,11,2,6,4,3,0,0
E0,14/09/2026,15:00,Everton,Arsenal,1,0,H,A Taylor,9,4,10,10,5,2,1,1,0,0
`;
const ids: Record<string, string> = { Arsenal: "arsenal", Everton: "everton" };
const st = buildCardStats(parseFdCsv(CSV), (n) => ids[n] ?? null, new Date("2026-09-25T00:00:00Z"), { minTeamGames: 3 });   // minRefGames mac dinh = 3

test("trong tai du 3 tran thi tinh duoc (nguong mac dinh 3); 1 tran thi null kem ly do", () => {
  assert.ok(cardInputsWhy(st, "Michael Oliver", "arsenal", "everton", 3).inputs);
  const r = cardInputsWhy(st, "Anthony Taylor", "arsenal", "everton", 3);
  assert.equal(r.inputs, null);
  assert.match(r.why, /moi co 1 tran/);
});
test("ly do: chua co ten, ten la, doi thieu mau", () => {
  assert.match(cardInputsWhy(st, null, "arsenal", "everton").why, /chua co ten trong tai/);
  assert.match(cardInputsWhy(st, "Ten La", "arsenal", "everton", 3).why, /khong co tran nao/);
  assert.match(cardInputsWhy(st, "Michael Oliver", "arsenal", "ghost", 3).why, /doi khach ghost: 0 tran/);
});
