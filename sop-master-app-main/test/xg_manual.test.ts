import { test } from "node:test";
import assert from "node:assert/strict";
import { SupabaseRepo } from "../src/repo.ts";
import { buildLeagueModel, lastXg, predictWithModel } from "../src/pipeline/strength.ts";

test("doc bang team_xg_history: phan trang qua 1000 dong, o trong thanh null", async () => {
  const row = { team: "A", match_date: "2026-12-01", opponent: "B", xg: "1.45", xga: "1.1", sp_xg: null, sp_xga: null };
  let calls = 0;
  const repo = new SupabaseRepo("http://x", "k", (async () => new Response(JSON.stringify(Array(calls++ ? 5 : 1000).fill(row)))) as typeof fetch);
  const r = await repo.loadXgHistory("2026-01-01");
  assert.equal(r.length, 1005);
  assert.equal(r[0].xg, 1.45);
  assert.equal(r[0].spXg, null);
});

test("xG: du 2 doi thi dung xG, loi the san va so chia theo giai; thieu thi lui ve ban thang", () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ home_club_id: i % 2 ? "a" : "b", away_club_id: i % 2 ? "b" : "a", goals_home: 1, goals_away: 1, kickoff_utc: `2026-10-0${i + 1}T12:00:00Z` }));
  const model = buildLeagueModel(rows as never)!;
  const g = (id: string) => Array.from({ length: 12 }, (_, i) => ({ teamId: id, oppId: id === "a" ? "b" : "a", date: `2026-11-${String(i + 1).padStart(2, "0")}`, xg: 1.3, xga: 1.3, spXg: null, spXga: null }));
  const xg = { home: lastXg(g("a"), "a", "2026-12-01"), away: lastXg(g("b"), "b", "2026-12-01") };
  const p = predictWithModel(model, "a", "b", 6, { xg })!;
  assert.equal(p.source, "xg_manual");
  assert.equal(p.nHome, 10);
  // giai hoa 1-1 -> khong co loi the san; xG moi doi bang TB giai 1.3 -> lambda = 1.3
  assert.equal(p.lambdaHome, 1.3);
  assert.equal(p.lambdaAway, 1.3);
  assert.equal(predictWithModel(model, "a", "b", 6, { xg: { home: xg.home, away: [] } })!.source, "goals_based");
});
