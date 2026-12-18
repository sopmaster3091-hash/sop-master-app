import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFotmobLeague, selectXgMatches } from "../src/pipeline/xgMatches.ts";

// JSON GIA LAP theo dang fixtures.allMatches cua FotMob; chua doi chieu voi phan hoi that.
const fm = (id: number, h: string, a: string, t: string, finished = true, cancelled = false) => ({ id, home: { name: h }, away: { name: a }, status: { finished, cancelled, utcTime: t } });

test("parseFotmobLeague: chi lay tran da xong, khong huy, du truong", () => {
  const j = { fixtures: { allMatches: [fm(1, "Arsenal", "Everton", "2026-12-01T15:00:00Z"), fm(2, "A", "B", "2026-12-02T15:00:00Z", false), fm(3, "A", "B", "2026-12-03T15:00:00Z", true, true), { id: 4, home: { name: "X" } }] } };
  assert.deepEqual(parseFotmobLeague(j), [{ id: "1", home: "Arsenal", away: "Everton", date: "2026-12-01" }]);
  assert.deepEqual(parseFotmobLeague({ matches: { allMatches: [fm(9, "A", "B", "2026-11-01T12:00:00Z")] } }).length, 1);
  assert.deepEqual(parseFotmobLeague(null), []);
});

test("selectXgMatches: doi ten ve ten chuan, bo doi khong ghep, loc ngay, gioi han so tran moi doi", () => {
  const names: Record<string, string> = { Arsenal: "Arsenal FC", Everton: "Everton FC", Chelsea: "Chelsea FC" };
  const resolve = (n: string) => names[n] ?? null;
  const mk = (id: number, h: string, a: string, d: string) => ({ league: "EPL", m: { id: String(id), home: h, away: a, date: d } });
  const all = [mk(1, "Arsenal", "Everton", "2026-12-01"), mk(2, "Arsenal", "Chelsea", "2026-11-20"), mk(3, "Chelsea", "Everton", "2026-11-10"), mk(4, "Arsenal", "Unknown FC", "2026-11-05"), mk(5, "Arsenal", "Everton", "2026-06-01")];
  const r = selectXgMatches(all, resolve, "2026-07-01", 2);
  assert.deepEqual(r.unmatched, { "Unknown FC": 1 });
  assert.ok(!r.matches.some((m) => m.matchId === "5"), "tran truoc ngay since bi loai");
  assert.deepEqual(r.matches.find((m) => m.matchId === "1"), { matchId: "1", date: "2026-12-01", home: "Arsenal FC", away: "Everton FC", league: "EPL" });
  // perTeam = 2: Arsenal co 1,2 ; Everton 1,3 ; Chelsea 2,3 -> ca 3 tran deu con it nhat mot doi thieu => giu du
  assert.equal(r.matches.length, 3);
  const r1 = selectXgMatches(all, resolve, "2026-07-01", 1);
  assert.deepEqual(r1.matches.map((m) => m.matchId), ["2", "1"]);   // tran moi nhat (1) giu; tran 2 con Chelsea thieu; tran 3 ca hai doi da du
});

test("parseFotmobLeague giu pageUrl (chi duong dan /matches/...) va selectXgMatches chuyen no sang XgMatchRef", () => {
  const json = { fixtures: { allMatches: [
    { id: 5749645, pageUrl: "/matches/inter-vs-monza/abc123#5749645", home: { name: "Inter" }, away: { name: "Monza" }, status: { finished: true, utcTime: "2026-08-22T18:45:00.000Z" } },
    { id: 5749648, pageUrl: "https://evil.example/x", home: { name: "Udinese" }, away: { name: "Como" }, status: { finished: true, utcTime: "2026-08-22T16:00:00.000Z" } },
  ] } };
  const ms = parseFotmobLeague(json);
  assert.equal(ms[0].pageUrl, "/matches/inter-vs-monza/abc123#5749645");
  assert.equal(ms[1].pageUrl, undefined);
  const rep = selectXgMatches(ms.map((m) => ({ league: "SERIE_A", m })), (n) => n, "2026-07-01");
  assert.equal(rep.matches.find((x) => x.matchId === "5749645")?.pageUrl, "/matches/inter-vs-monza/abc123#5749645");
});
