import { test } from "node:test";
import assert from "node:assert/strict";
import { fillH2H } from "../src/pipeline/h2h.ts";
import { addResults } from "../src/pipeline/results.ts";
import { leagueOfStage, h2hPageUrl, normalizeDay, parseH2HPage } from "../src/providers/liveScore.ts";
import { ProviderError } from "../src/providers/types.ts";
import { MemoryRepo } from "./helpers.ts";

const row = () => ({ match_id: "20261220_LIGUE_1_rennes_monaco", league_code: "LIGUE_1", home_team: "Rennes", away_team: "AS Monaco", kickoff_time_gmt7: "2026-12-20T15:00:00.000Z" } as Record<string, unknown>);
const fx = { providerFixtureId: "1", homeName: "Rennes", awayName: "AS Monaco", kickoffUtc: "2026-12-20T15:00:00.000Z" } as never;
const item = (date: string) => ({ date, home: "Rennes", away: "AS Monaco", score: "1-0", competition: null });
const extra = () => { const x = { calls: 0, fixturesOnDate: async () => [fx], headToHead: async () => { x.calls++; return [item("2026-03-01"), item("2025-10-01")]; } }; return x; };
const primary = (fail = false) => ({ quota: () => ({ remaining: null, used: 0 }), fixturesOnDate: async () => { if (fail) throw new ProviderError("sportapi", "rate", "het"); return [fx]; },
  teamIdsFor: async () => new Map([["1", { home: 1, away: 2 }]]), headToHead: async () => [item("2026-03-02")] });

test("H2H: LiveScore bo sung cho SportAPI, gop trung tran lech 1 ngay, chi hoi mot lan", async () => {
  const repo = new MemoryRepo(), ls = extra();
  const r = row(); await fillH2H([r], primary(), "2026", repo, 20, ls);
  assert.deepEqual((r.h2h_history as { date: string }[]).map((x) => x.date), ["2026-03-02", "2025-10-01"]);
  await fillH2H([row()], primary(), "2026", repo, 20, ls);
  assert.equal(ls.calls, 1);
});
test("H2H: SportAPI loi hoac khong co khoa thi van lay tu LiveScore", async () => {
  for (const src of [primary(true), undefined]) {
    const r = row(); await fillH2H([r], src, "2026", new MemoryRepo(), 20, extra());
    assert.equal((r.h2h_history as unknown[]).length, 2);
  }
});
test("LiveScore H2H: doc trang web, chi nhan tran da xong giua dung hai doi", () => {
  const ev = (homeName: string, awayName: string, statusCode = "FT") => ({ statusCode, startDateTimeString: "20220915164500", homeName, awayName, homeScore: "2", awayScore: "1", stage: { isCup: true, countryName: "Europa League 22/23" } });
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { initialEventData: { event: { headToHead: { h2h: [{ events: [ev("Rennes", "AS Monaco"), ev("Rennes", "Lyon"), ev("AS Monaco", "Rennes", "NS")] }] } } } } } })}</script>`;
  assert.deepEqual(parseH2HPage(html, "Rennes", "AS Monaco"), [{ date: "2022-09-15", home: "Rennes", away: "AS Monaco", score: "2-1", competition: "Europa League 22/23" }]);
  assert.equal(parseH2HPage("<html></html>", "Rennes", "AS Monaco"), null);
  assert.equal(h2hPageUrl({ leagueCode: "C3", homeName: "FK Crvena Zvezda", awayName: "Trabzonspor", providerFixtureId: "1883630" } as never), "https://www.livescore.com/en/football/europe/conference-league/fk-crvena-zvezda-vs-trabzonspor/1883630/h2h/");
});
test("BXH: cong tran moi len bang da luu (ghi chong), khong tinh lai tran da co", () => {
  const saved = ["a", "b"].map((team_id, i) => ({ team_id, position: i + 1, played: 6, points: 10 - i, goal_diff: 0, updated_at: "2026-12-14T00:00:00Z" }));
  const m = (kickoff_utc: string) => ({ kickoff_utc, home_club_id: "b", away_club_id: "a", goals_home: 2, goals_away: 0 } as never);
  const { table } = addResults(saved, [m("2026-12-10T20:00:00Z"), m("2026-12-16T20:00:00Z")], 8);
  assert.deepEqual(table.map((r) => [r.teamId, r.played, r.points]), [["b", 7, 12], ["a", 7, 10]]);
});

test("LiveScore cup: ten giai o Cnm, Snm chi la vong; 03:00 ngay 18 GMT+7 = 20:00 UTC ngay 17", () => {
  const day = { Stages: [{ Snm: "League Stage", Cnm: "Conference League", Events: [{ Eid: "1", Eps: "NS", Esd: 20261218030000, T1: [{ Nm: "Ajax" }], T2: [{ Nm: "Getafe" }] }] }] };
  const [f] = normalizeDay(day, "2026");
  assert.equal(f.leagueCode, "C3"); assert.equal(f.kickoffUtc, "2026-12-17T20:00:00.000Z");
  assert.equal(leagueOfStage("Play-offs", "Champions League"), "C1");
  assert.equal(leagueOfStage("League Stage", "AFC Champions League"), null);
  assert.equal(leagueOfStage("Qualification", "Europa League"), null);
});
