// Kiem tra cac diem giao nhau khi gop hai ban GD4a (ban co stats4a/E-16/ft90 va ban co phut/BXH-cup/Live Standings Trigger).
import { test } from "node:test";
import assert from "node:assert/strict";
import { AuditSources } from "../src/providers/auditSources.ts";
import { toNorm } from "../src/providers/sportApi.ts";
import { tableFor } from "../src/pipeline/standings.ts";
import { toFixtureRow } from "../src/repo.ts";
import type { FixtureRow } from "../src/repo.ts";

test("SportAPI AET: ti so 90 phut null (khong tat toan) nhung giu ti so cuoi trong extra -> luu vao fixtures", () => {
  const n = toNorm({ id: 1, status: "AET", home_score: 3, away_score: 2, home_team: "a", away_team: "b", kickoff_utc: "2026-12-06T12:00:00Z" } as never, "C1", "2026");
  assert.equal(n.goalsHome, null);
  assert.deepEqual(n.extra, { kind: "AET", finalHome: 3, finalAway: 2 });
  const row = toFixtureRow(n, "a", "b");
  assert.equal(row.goals_home, null); assert.equal(row.decided_in, "AET"); assert.equal(row.et_goals_home, 3);
});

test("BXH: thu tu hang theo luat tung giai (EPL hieu so truoc), khong dem trung tran cung ngay", () => {
  const f = (h: string, a: string, gh: number, ga: number, d: string): FixtureRow => ({ provider: "p", provider_fixture_id: `${h}${a}${d}`, league_code: "EPL", season: "2026", kickoff_utc: `${d}T15:00:00Z`, status: "FT", home_name: h, away_name: a, home_club_id: h, away_club_id: a, goals_home: gh, goals_away: ga });
  const rows = [f("a", "b", 1, 0, "2026-08-01"), f("a", "b", 1, 0, "2026-08-01"), f("c", "a", 3, 0, "2026-08-08"), f("b", "c", 0, 0, "2026-08-15")];
  const t = tableFor("EPL", rows, new Date("2026-09-01T00:00:00Z"));
  assert.equal(t.find((r) => r.teamId === "a")!.played, 2, "tran a-b ghi hai nguon chi tinh mot lan");
  assert.deepEqual(t.map((r) => r.position), [1, 2, 3]);
});

test("AuditSources: chi tiet tran FT chi goi SportAPI mot lan khi ghi phut va the/goc cung dung", async () => {
  let calls = 0;
  const sport = { quota: () => ({ remaining: null, limit: null, used: 0 }), fixtureDetails: async (ids: string[]) => { calls++; return ids.map((id) => ({ providerFixtureId: id, status: "FT", xg: [1, 1] })); } };
  const ls = { quota: () => ({ used: 0 }) };
  const src = new AuditSources(sport as never, ls as never);
  assert.equal((await src.fixtureDetails(["9"])).length, 1);
  assert.equal((await src.fixtureDetails(["9"])).length, 1);
  assert.equal(calls, 1);
});
