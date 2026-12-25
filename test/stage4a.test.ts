import { test } from "node:test";
import assert from "node:assert/strict";
import { standingsOf } from "../src/pipeline/standings.ts";
import { checkPriorAudit } from "../src/pipeline/priorAudit.ts";
import { runStats4a } from "../src/pipeline/stats4a.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";

const fx = { provider: "footballdata", provider_fixture_id: "1", league_code: "EPL", season: "2026", kickoff_utc: "2026-12-06T12:30:00.000Z", status: "FT", home_club_id: "arsenal", away_club_id: "everton", goals_home: 2, goals_away: 0 } as never;
const id = "20261206_EPL_arsenal_everton";
const base = { match_id: id, kickoff_time_gmt7: "2026-12-06T12:30:00.000Z", league_code: "EPL" } as never;
const now = new Date("2026-12-06T23:00:00Z");

test("BXH: 3 diem, hieu so, khong dem trung tran", () => {
  const r = standingsOf("EPL", "2026", [fx, fx], now);
  assert.deepEqual(r.map((x) => [x.team_id, x.position, x.played, x.points, x.goal_diff]), [["arsenal", 1, 1, 3, 2], ["everton", 2, 1, 0, -2]]);
});
test("E-16: chi chan khi tran da ket thuc ma chua audit", async () => {
  const repo = new MemoryRepo(CLUBS);
  repo.baselines.set(id, base);
  assert.deepEqual(await checkPriorAudit(repo, "2026", now), []);
  await repo.upsertFixtures([fx]);
  assert.deepEqual(await checkPriorAudit(repo, "2026", now), [id]);
  repo.audits.set(id, { match_id: id, audit_verified: true });
  assert.deepEqual(await checkPriorAudit(repo, "2026", now), []);
});
test("4a: ghi the/thay nguoi mot lan, giu nguyen payload cu", async () => {
  const repo = new MemoryRepo(CLUBS);
  repo.baselines.set(id, base);
  repo.audits.set(id, { match_id: id, audit_verified: true, audit_payload: { old: 1 } });
  const source = {
    fixturesOnDate: async () => [{ providerFixtureId: "9", homeName: "Arsenal", awayName: "Everton" } as never],
    fixtureDetails: async () => [{ events: [{ minute: 50, type: "card", detail: "red card", teamName: "Everton", playerName: "x" }], players: [] } as never],
  };
  assert.equal((await runStats4a({ repo, source, now, season: "2026" })).filled, 1);
  const p = repo.audits.get(id)!.audit_payload as { old: number; g4a: { cards: unknown[] } };
  assert.equal(p.old, 1); assert.equal(p.g4a.cards.length, 1);
  assert.equal((await runStats4a({ repo, source, now, season: "2026" })).filled, 0);
});

test("4a: nguon chua co chi tiet thi nghi 60 phut, khong goi lai moi 15 phut va khong bo doi cac tran sau", async () => {
  const repo = new MemoryRepo(CLUBS);
  repo.baselines.set(id, base);
  repo.audits.set(id, { match_id: id, audit_verified: true });
  repo.clock = now;   // dong ho gia lap cua MemoryRepo dung cho done_at trong scan_log
  let calls = 0;
  const source = { fixturesOnDate: async () => { calls++; return []; }, fixtureDetails: async () => [] };
  assert.deepEqual(await runStats4a({ repo, source, now, season: "2026" }), { filled: 0, missing: 1 });
  const soon = new Date(now.getTime() + 15 * 60000);
  assert.deepEqual(await runStats4a({ repo, source, now: soon, season: "2026" }), { filled: 0, missing: 0 });
  assert.equal(calls, 1);
  const later = new Date(now.getTime() + 61 * 60000);
  await runStats4a({ repo, source, now: later, season: "2026" });
  assert.equal(calls, 2);
});

test("BXH theo luat tung giai: cung diem, La Liga xet doi dau, Premier League xet hieu so", () => {
  const m = (h: string, a: string, gh: number, ga: number) => ({ home_club_id: h, away_club_id: a, goals_home: gh, goals_away: ga }) as never;
  // a va b cung 6 diem; a thang doi dau, b hieu so hon.
  const list = [m("a", "b", 1, 0), m("b", "a", 0, 0), m("a", "c", 1, 0), m("c", "a", 1, 0), m("b", "c", 5, 0), m("c", "b", 0, 0), m("b", "d", 1, 0)];
  const order = (lg: string, x = list) => standingsOf(lg, "2026", x, now).map((r) => r.team_id).filter((t) => t === "a" || t === "b");
  const level = [...list.slice(0, 6), m("a", "d", 0, 0), m("b", "d", 1, 0)];
  assert.deepEqual(standingsOf("LALIGA", "2026", level, now).filter((r) => r.team_id === "a" || r.team_id === "b").map((r) => r.points), [8, 8]);
  assert.deepEqual(order("LALIGA", level), ["a", "b"]);
  assert.deepEqual(order("EPL", level), ["b", "a"]);
  // Chua da du hai luot doi dau thi La Liga xet hieu so truoc.
  assert.deepEqual(order("LALIGA", level.filter((_, i) => i !== 1).concat(m("a", "e", 0, 0), m("b", "e", 0, 0))), ["b", "a"]);
});

test("4a: lan dau nguon chua co phut thi dau (chi 1 the do) => sau 60 phut lay lai, du 9 the, khong mat du lieu cu; du phut thi dung", async () => {
  const repo = new MemoryRepo(CLUBS);
  repo.baselines.set(id, base);
  repo.audits.set(id, { match_id: id, audit_verified: true });
  repo.clock = now;
  const red = { minute: 54, type: "card", detail: "red card", teamName: "Everton", playerName: "C. Oulai" };
  const yellows = [19, 34, 37, 41, 45, 59, 79].map((m, i) => ({ minute: m, type: "card", detail: "yellow card", teamName: i % 2 ? "Arsenal" : "Everton", playerName: "P" + i }));
  let detail: Record<string, unknown> = { events: [red], players: [] };
  const source = { fixturesOnDate: async () => [{ providerFixtureId: "9", homeName: "Arsenal", awayName: "Everton" } as never], fixtureDetails: async () => [detail as never] };
  await runStats4a({ repo, source, now, season: "2026" });
  const g = () => (repo.audits.get(id)!.audit_payload as { g4a: { cards: unknown[]; attempts: number; minutes: unknown[] } }).g4a;
  assert.equal(g().cards.length, 1); assert.equal(g().attempts, 1);
  assert.equal((await runStats4a({ repo, source, now: new Date(now.getTime() + 15 * 60000), season: "2026" })).filled, 0, "chua du 60 phut thi chua hoi lai");
  const t1 = new Date(now.getTime() + 61 * 60000); repo.clock = t1;
  detail = { events: [red, ...yellows], players: [{ name: "P1", teamName: "Arsenal", minutes: 90, started: true }] };
  assert.equal((await runStats4a({ repo, source, now: t1, season: "2026" })).filled, 1);
  assert.equal(g().cards.length, 8); assert.equal(g().attempts, 2);
  assert.equal((await runStats4a({ repo, source, now: new Date(t1.getTime() + 120 * 60000), season: "2026" })).filled, 0, "da co phut thi dau => day du, khong lay lai nua");
});
