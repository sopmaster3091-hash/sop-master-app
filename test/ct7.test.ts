import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRows, ols, report } from "../src/pipeline/ct7.ts";
import type { M, P } from "../src/pipeline/ct7.ts";

test("ols tim lai dung he so", () => {
  const x = [[0], [1], [0], [1], [2]], f = ols(x, x.map((r) => 1 - 0.2 * r[0]), ["a", "b", "c", "d", "e"])!;
  assert.ok(Math.abs(f.beta[0] + 0.2) < 1e-9);
});

test("vang chu luc duoc dem dung vi tri va chi dung du lieu truoc tran", () => {
  const squad = (t: string, drop: boolean): P[] => ["GK", "CB", "ST"].filter((r) => !(drop && r === "ST"))
    .map((r) => ({ id: `${t}-${r}`, min: 90, start: true, role: r, xg: r === "ST" ? 1 : 0.1, xa: 0.1, def: 3 }));
  const ms: M[] = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, date: `2026-09-${String(i + 1).padStart(2, "0")}T12:00:00Z`, teams: ["A", "B"], players: [squad("A", i === 7), squad("B", false)] }));
  const rows = buildRows(ms);
  assert.equal(rows.length, 4);                       // 2 tran sau khi moi doi co du 6 tran
  const last = rows[2];
  assert.deepEqual(last.byRole, [0, 0, 0, 0, 0, 1]);
  assert.ok(last.att < -0.5 && last.byPart[0] > 0.5);
  assert.match(report(rows), /CHUA DU DU LIEU/);
});
