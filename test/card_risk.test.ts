import { test } from "node:test";
import assert from "node:assert/strict";
import { fdCsvUrl, parseCsv, parseFdCsv, parseFdDate, sameReferee } from "../src/providers/footballDataCsv.ts";
import { buildCardStats, cardInputsFrom, loadCardRisk } from "../src/pipeline/cardRisk.ts";
import { ccri } from "../engine/index.ts";

const CSV = `\uFEFFDiv,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,Referee,HS,AS,HF,AF,HC,AC,HY,AY,HR,AR
E0,10/08/2026,20:00,Arsenal,Everton,2,0,H,M Oliver,10,5,10,12,6,3,1,2,0,0
E0,17/08/26,15:00,Everton,Man United,1,1,D,"A Taylor",8,9,11,13,4,4,2,3,0,1
E0,24/08/2026,15:00,Man United,Arsenal,0,2,A,M Oliver,7,12,9,8,3,7,3,4,1,0
E0,31/08/2026,15:00,Arsenal,Man United,3,0,H,Michael Oliver,14,3,12,14,8,1,2,2,0,0
E0,07/09/2026,15:00,Everton,Arsenal,0,0,D,M Oliver,5,9,15,11,2,6,4,3,0,0
E0,14/09/2026,15:00,Arsenal,Everton,1,0,H,M Oliver,9,4,10,10,5,2,1,1,0,0
E0,21/09/2026,15:00,Man United,Everton,2,2,D,,9,9,12,12,4,4,2,2,0,0
E0,28/09/2026,15:00,Everton,Arsenal,,,,M Oliver,,,,,,,,,,
`;
const ids: Record<string, string> = { Arsenal: "arsenal", Everton: "everton", "Man United": "manchester-united" };
const resolve = (n: string) => ids[n] ?? null;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("CSV football-data: doc BOM, dau ngoac kep, ngay dd/mm/yy, o trong; tran chua da (khong so) van doc nhung thieu so", () => {
  assert.deepEqual(parseCsv('a,"b,c",d\r\n1,2,3\n'), [["a", "b,c", "d"], ["1", "2", "3"]]);
  assert.deepEqual([parseFdDate("17/08/26"), parseFdDate("24/08/2026"), parseFdDate("xx")], ["2026-08-17", "2026-08-24", null]);
  const m = parseFdCsv(CSV);
  assert.equal(m.length, 8);
  assert.deepEqual([m[0].referee, m[0].hf, m[0].af, m[0].hy, m[0].ay, m[0].hr, m[0].ar], ["M Oliver", 10, 12, 1, 2, 0, 0]);
  assert.equal(m[1].referee, "A Taylor");
  assert.equal(m[6].referee, null);
  assert.deepEqual([m[7].hy, m[7].hf], [null, null]);
  assert.equal(fdCsvUrl("EPL", "2026"), "https://www.football-data.co.uk/mmz4281/2627/E0.csv");
  assert.equal(fdCsvUrl("C1", "2026"), null);
});

test("Ghep ten trong tai: M Oliver ~ Michael Oliver; khac ten khong ghep; ten co hai tu", () => {
  assert.equal(sameReferee("M Oliver", "Michael Oliver"), true);
  assert.equal(sameReferee("M Oliver", "A Oliver"), false);
  assert.equal(sameReferee("M Oliver", "Anthony Taylor"), false);
  assert.equal(sameReferee("Gil Manzano", "J. Gil Manzano"), true);
  assert.equal(sameReferee("Oliver", "Michael Oliver"), true);
});

test("CT10: TB the vang/do cua trong tai va TB pham loi moi doi (10 tran gan nhat), chi dung tran truoc asOf, thieu mau thi null", () => {
  const rows = parseFdCsv(CSV);
  const st = buildCardStats(rows, resolve, new Date("2026-09-25T00:00:00Z"), { minRefGames: 5, minTeamGames: 3 });
  // M Oliver (gom ca "Michael Oliver"): 5 tran truoc 25/9 co du so: the vang 3,7,4,7,2 ; the do 0,1,0,0,0
  const r = st.referee("Michael Oliver")!;
  assert.equal(r.games, 5); near(r.yellow, (3 + 7 + 4 + 7 + 2) / 5); near(r.red, 1 / 5);
  assert.equal(st.referee("A Taylor"), null);                           // moi 1 tran < 5
  // Everton: khach 12 (10/8), nha 11 (17/8), nha 15 (7/9), khach 10 (14/9), khach 12 (21/9) ; Arsenal: nha 10, khach 8, nha 12, khach 11, nha 10
  const ev = st.fouls("everton")!, ar = st.fouls("arsenal")!;
  assert.equal(ev.games, 5); near(ev.avg, 12); near(ar.avg, 10.2);
  assert.equal(st.fouls("nobody"), null);
  const early = buildCardStats(rows, resolve, new Date("2026-08-20T00:00:00Z"));
  assert.equal(early.referee("M Oliver"), null);                        // chua du tran truoc ngay do
});

test("CT10: ghep thanh dau vao CCRI; thieu ten trong tai thi null (khong dien thay); cong thuc ra dung", () => {
  const rows = parseFdCsv(CSV);
  const st = buildCardStats(rows, resolve, new Date("2026-09-25T00:00:00Z"), { minRefGames: 5, minTeamGames: 3 });
  assert.equal(cardInputsFrom(st, null, "arsenal", "everton"), null);
  assert.equal(cardInputsFrom(st, "Ten La", "arsenal", "everton"), null);
  const c = cardInputsFrom(st, "Michael Oliver", "arsenal", "everton")!;
  near(c.yellowRefAvg, 4.6); near(c.redRefAvg, 0.2); near(c.foulsHome, 10.2); near(c.foulsAway, 12);
  near(ccri(c.yellowRefAvg, c.redRefAvg, c.foulsHome, c.foulsAway), 0.6 * 4.6 + 1.5 * 0.2 + 0.15 * (10.2 + 12));
});

test("loadCardRisk: khong co nguon trong tai thi khong tai gi; co thi tai mua nay + mua truoc, giai loi bo qua", async () => {
  let calls = 0; const urls: string[] = [];
  const f = (async (u: string) => { calls++; urls.push(u); return u.includes("/2627/E0") ? new Response(CSV, { status: 200 }) : new Response("", { status: 404 }); }) as typeof fetch;
  const base = { leagues: ["EPL", "LALIGA"] as never, season: "2026", now: new Date("2026-09-25T00:00:00Z"), fetchImpl: f, resolve: (n: string) => resolve(n) };
  assert.equal(await loadCardRisk({ ...base }), null); assert.equal(calls, 0);
  const fn = (await loadCardRisk({ ...base, refereeOf: async () => "Michael Oliver" }))!;
  assert.equal(calls, 4);                                               // 2 giai x 2 mua
  assert.ok(urls.some((u) => u.includes("/2526/E0.csv")) && urls.some((u) => u.includes("/2627/SP1.csv")));
  assert.notEqual(await fn("arsenal", "everton", "EPL", "2026-09-26T15:00:00Z"), null);
  assert.equal(await fn("arsenal", "everton", "LALIGA", "2026-09-26T15:00:00Z"), null);
});
