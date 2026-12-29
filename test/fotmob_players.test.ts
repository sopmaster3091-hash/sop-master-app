import test from "node:test";
import assert from "node:assert/strict";
import { coachLabels, matchRows, matchUnavailable } from "../src/providers/fotmobPlayers.ts";
import { firstLegLabel } from "../src/pipeline/lockin.ts";
import { analyzeSquad, withRoles } from "../src/pipeline/squad.ts";
import { fatigueUnits, fatigueXgFactor, overloadFactor } from "../engine/lfi.ts";

test("FotMob: doc phut, diem, loi, vang mat", () => {
  const stat = (value: number) => ({ stat: { value } });
  const props = { content: {
    lineup: { homeTeam: { starters: [{ id: 1, name: "José Gayà", shirtNumber: "14", usualPlayingPositionId: 1, horizontalLayout: { x: 0.3, y: 0.1 } }], subs: [],
      unavailable: [{ name: "A Bee", unavailability: { type: "injury", expectedReturn: "Doubtful" } }] } },
    playerStats: { "1": { stats: [{ stats: { "Minutes played": stat(90), "FotMob rating": stat(7.1), "Fouls committed": stat(3), "Errors led to goal": stat(1) } }] } } } };
  const [r] = matchRows(props);
  assert.deepEqual([r.player_id, r.minutes_played, r.rating, r.fouls, r.errors_leading_to_shot, r.role], ["af:gaya:14", 90, 7.1, 3, 1, "FB"]);
  assert.equal(matchUnavailable(props)[0].type, "injury");
});

test("CT11 qua tai 45 ngay va nguoi moi tro lai", () => {
  assert.deepEqual([720, 721, 810, 811].map(overloadFactor), [1, 1.03, 1.03, 1.06]);
  const XI = withRoles(Array.from({ length: 11 }, (_, i) => ({ id: `p${i}:${i}`, name: `P${i}`, pos: i ? "M" : "G", grid: null })));
  const kickoff = new Date("2026-12-27T15:00:00Z");
  const row = (i: number, date: string) => ({ match_ref: date, match_date: date, club_id: "x", player_id: `af:p${i}:${i}`, player_name: `P${i}`, minutes_played: 90, competition_kind: "domestic_league", is_starter: true, rating: 7, pos: "M", role: "CM", fouls: 0, yellow_cards: 0, red_cards: 0, source: "fotmob" });
  const dates = ["2026-11-20", "2026-12-06", "2026-12-13", "2026-12-20"];
  const log = dates.flatMap((d) => XI.map((_, i) => row(i, d))).filter((r) => r.player_id !== "af:p5:5" || r.match_date === "2026-11-20");
  const injuries = [{ player_id: "af:p5:5", club_id: "x", match_date: "2026-12-06", type: "injury" }];
  const a = analyzeSquad({ clubId: "x", starters: XI, subs: [], log, kickoff });
  const b = analyzeSquad({ clubId: "x", starters: XI, subs: [], log, kickoff, injuries });
  assert.ok(a.rqi !== null && b.rqi !== null && b.rqi < a.rqi);
});

test("met moi: 1 tran/tuan = 1, 2 tran = 2; he so xG tat mac dinh, chan 5%", () => {
  assert.equal(fatigueUnits(90, 180), 1);
  assert.equal(fatigueUnits(180, 360), 2);
  assert.equal(fatigueXgFactor(1, 1), 1);
  assert.equal(fatigueXgFactor(5, 0), 1);   // he so mac dinh = 0 theo backtest
  assert.ok(Math.abs(fatigueXgFactor(2, 1, 0.04) - 0.96) < 1e-9);
  assert.equal(fatigueXgFactor(5, 0, 0.04), 0.95);
});

test("ung bien HLV: cuu tran va thay te", () => {
  const out = coachLabels({ header: { teams: [{ score: 2 }, { score: 1 }] }, content: { matchFacts: { events: { events: [
    { type: "Substitution", isHome: true, time: 60, homeScore: 0, awayScore: 1 },
    { type: "Substitution", isHome: false, time: 65, homeScore: 0, awayScore: 1 } ] } } } });
  assert.deepEqual(out.map((x) => [x.side, x.label]), [["home", "CUU_TRAN"], ["away", "THAY_TE"]]);
});

test("nhan luot ve khi cach biet tu 2 ban", () => {
  const rows = [{ home_club_id: "b", away_club_id: "a", goals_home: 3, goals_away: 1, kickoff_utc: "2027-02-16T20:00:00Z" }];
  assert.equal(firstLegLabel(rows, "a", "b", new Date("2027-02-23T20:00:00Z")), "[LUOT VE] doi nha thua luot di 2 ban");
  assert.equal(firstLegLabel(rows, "b", "a", new Date("2027-02-23T20:00:00Z")), null);
});
