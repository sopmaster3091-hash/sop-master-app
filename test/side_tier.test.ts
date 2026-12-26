import test from "node:test";
import assert from "node:assert/strict";
import { actualsOf, parseCandidateCode, settlePick } from "../src/pipeline/settlement.ts";
import { cardHcpEdge, cardMu, extraCandidatesFor, isDerby, tensionOf } from "../src/pipeline/sideMarkets.ts";

const minutes = Array.from({ length: 22 }, (_, i) => ({ player: `P${i}` }));
const audit = { g4a: { minutes, corners: { home: 7, away: 3 }, cards: [
  { player: "P1", card: "yellow card" }, { player: "P1", card: "yellow card" }, { player: "P2", card: "red card" }, { player: "P3", card: "yellow card" }, { player: "Coach", card: "red card" }] } };

test("diem the va tat toan goc/the", () => {
  const a = actualsOf(audit);
  assert.equal(a.cardPoints, 6);
  assert.equal(settlePick("CARD_OU", "OVER", 4.5, 0, 0, a), "WIN");
  assert.equal(settlePick("CORNER_OU", "UNDER", 10, 0, 0, a), "PUSH");
  assert.equal(settlePick("CORNER_AH", "HOME", -4.5, 0, 0, a), "LOSE");
  assert.deepEqual(parseCandidateCode("CORNER_AH_AWAY_-1.5"), { market: "CORNER_AH", selection: "AWAY", line: -1.5 });
});
test("thieu so lieu that thi chua tat toan", () => {
  const a = actualsOf({ g4a: { minutes: [], cards: audit.g4a.cards } });
  assert.equal(settlePick("CARD_OU", "OVER", 4.5, 0, 0, a), null);
  assert.equal(settlePick("CORNER_OU", "OVER", 9.5, 0, 0, a), null);
});
test("keo the chi vao khi ky vong lech dong >= 1", () => {
  const lines = [{ kind: "CARD" as const, market: "OU" as const, line: 4, a: 1.9, b: 1.9, bookmaker: "x" }];
  assert.equal(extraCandidatesFor({ lines, corners: null, cards: { home: 2.3, away: 2.3 } }).length, 0);
  assert.deepEqual(extraCandidatesFor({ lines, corners: null, cards: { home: 2.8, away: 2.8 } }).map((c) => c.selection), ["OVER"]);
});

test("chap the: chia theo pham loi + loi choi, edge >= 0.5 moi vao", () => {
  const payload = { ccri: { inputs: { yellowRefAvg: 4, redRefAvg: 0.2, foulsHome: 14, foulsAway: 9 } } };
  const mu = cardMu(payload, 23)!;
  assert.ok(mu.home > mu.away);
  assert.ok(cardMu(payload, 23, { home: ["lowblock"], away: ["possession"] })!.home > mu.home);
  const lines = [{ kind: "CARD" as const, market: "AH" as const, line: 0, a: 1.9, b: 1.9, bookmaker: "x" }];
  const c = extraCandidatesFor({ lines, corners: null, cards: mu });
  assert.deepEqual(c.map((x) => [x.market, x.selection, x.backs]), [["CARD_AH", "HOME", null]]);
  assert.equal(cardHcpEdge({ home: 2, away: 2 }, -0.5), -0.5);
  assert.equal(tensionOf(1, isDerby("Arsenal", "Tottenham Hotspur")), 1.15);
  assert.equal(settlePick("CARD_AH", "HOME", 0, 0, 0, actualsOf({ g4a: { minutes, cards: [{ player: "P1", card: "red card", side: "home" }] } })), "WIN");
});
