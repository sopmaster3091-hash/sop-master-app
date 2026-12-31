import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyText, gradeAll } from "../src/pipeline/hocLieu.ts";

test("hoc lieu: cham ca keo du chuan khong duoc vao tang", () => {
  const q = (market: string, selection: string, line: number | null) => ({ code: `${market}_${selection}${line === null ? "" : `_${line}`}`, market, selection, line, odds: 2, pModel: 0.6, pMarket: 0.5, edge: 0.03 });
  const h = gradeAll([{ match_id: "20261230_A", tier1_market_code: "1X2_AWAY", tier2_market_code: null, qualified: [q("1X2", "AWAY", null), q("OU", "OVER", 2.5), q("CORNER_OU", "OVER", 9.5)] }],
    [{ match_id: "20261230_A", ft_score_actual: "0-2", audit_payload: null }]);
  assert.deepEqual(h.matches[0].picks.map((p) => [p.tier, p.result]), [[1, "WIN"], [null, "LOSE"], [null, null]]);
  assert.equal(h.summary.find((g) => g.group === "Không chọn")!.lose, 1);
});

test("hoc lieu: keo bi dong tien chan van duoc cham, mail ngay liet ke", () => {
  const c = { market: "OU", selection: "OVER", line: 2.5, odds: 2, pModel: 0.65, pMarket: 0.5, pFinal: 0.545, edge: 0.045, backs: null };
  const h = gradeAll([{ match_id: "20261230_EPL_a_b", tier1_market_code: null, tier2_market_code: null, cands: [c], market_money: { ou: { side: "under" } } }],
    [{ match_id: "20261230_EPL_a_b", ft_score_actual: "2-1", audit_payload: null }]);
  assert.equal(h.matches[0].picks[0].blocked, true);
  assert.match(dailyText(h, "20261230")!, /bị dòng tiền chặn/);
  assert.equal(dailyText(h, "20261231"), null);
});
