import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreFormulas, scoreMarkets, sideOutcomes, type HistRow } from "../extra/learning.ts";
import { errorMail } from "../src/lockAlert.ts";

// 60 vong, 2 doi: chu nha luon 7 goc, khach 3.
const history: HistRow[] = Array.from({ length: 60 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), [h, a] = i % 2 ? ["A", "B"] : ["B", "A"];
  return [{ team: h, match_date: d, opponent: a, corners_for: 7, corners_against: 3, goals_for: 2, goals_against: 1, is_home: true },
    { team: a, match_date: d, opponent: h, corners_for: 3, corners_against: 7, goals_for: 1, goals_against: 2, is_home: false }];
}).flat();

test("tu hoc: do cong thuc goc khong nhin truoc", () => {
  const out = scoreFormulas(history, new Map([["A", "EPL"], ["B", "EPL"]]));
  const venue = out.find((f) => f.formula === "theo_san")!;
  assert.ok(venue.matches > 0); assert.equal(venue.diffError, 0); assert.equal(venue.sideHit, 1);
});

test("tu hoc: cham keo goc, chap duong = nha chap", () => {
  const { rows } = sideOutcomes([{ match_id: "m", match_date: "2026-06-01", home_id: "A", away_id: "B", corners: { home: 7, away: 3 }, cards: 5,
    side: { corner_handicap_line: 2.5, corner_odds_home: 1.9, corner_odds_away: 1.9, corner_ou_line: 9.5, corner_odds_over: 1.9, corner_odds_under: 1.9, card_ou_line: 4.5, card_odds_over: 1.8, card_odds_under: 2 } }], history, 4);
  assert.deepEqual(rows.map((r) => `${r.market} ${r.selection} ${r.result}`), ["CORNER_AH HOME_-2.5 WIN", "CORNER_AH AWAY_2.5 LOSE", "CORNER_OU OVER_9.5 WIN", "CORNER_OU UNDER_9.5 LOSE", "CARD_OU OVER_4.5 WIN", "CARD_OU UNDER_4.5 LOSE"]);
  assert.equal(scoreMarkets(rows).length, 3);
});

test("mail loi: gop theo ma va buoc", () => {
  const e = { error_code: "E-13", stage: "G4B", match_id: "m", occurred_at: "2026-12-25T00:00:00Z", details: {} };
  assert.match(errorMail([e, e]), /E-13 \(G4B\): 2 lan/);
});
