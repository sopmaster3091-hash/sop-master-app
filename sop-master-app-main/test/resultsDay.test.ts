import { test } from "node:test";
import assert from "node:assert/strict";
import { runResults } from "../src/pipeline/results.ts";
import { ProviderError } from "../src/providers/types.ts";
import { CLUBS, MemoryRepo } from "./helpers.ts";

test("GD4a: nguon mua khong co ty so thi lay tu nguon theo ngay; nguon dau loi thi thu nguon sau", async () => {
  const repo = new MemoryRepo(CLUBS);
  const id = "20261206_EPL_arsenal_everton";
  repo.baselines.set(id, { match_id: id, kickoff_time_gmt7: "2026-12-06T12:30:00.000Z", league_code: "EPL" } as never);
  const quota = () => ({ remaining: null, limit: null, used: 0 });
  const bad = { name: "livescore" as const, quota, fixturesOnDate: async () => { throw new ProviderError("livescore", "auth", "403"); } };
  const ok = { name: "sportapi" as const, quota, fixturesOnDate: async () => [{ provider: "sportapi" as const, providerFixtureId: "1", leagueCode: "EPL" as const, season: "2026", kickoffUtc: "2026-12-06T12:30:00.000Z", status: "FT" as const, homeName: "Arsenal", awayName: "Everton", goalsHome: 2, goalsAway: 0 }] };
  const r = await runResults({ repo, providers: [], daySources: [bad, ok], now: new Date("2026-12-06T15:00:00Z"), season: "2026" });
  assert.equal(r.audited, 1);
  assert.equal(repo.audits.get(id)!.ft_score_actual, "2-0");
});
