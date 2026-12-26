import { test } from "node:test";
import assert from "node:assert/strict";
import { sameClub } from "../src/providers/nameMatch.ts";

test("Gladbach: moi nguon viet mot kieu van ghep duoc, khong ghep nham Dortmund", () => {
  const names = ["Borussia Monchengladbach", "Borussia Mönchengladbach", "Borussia M'gladbach", "B. Monchengladbach", "M'gladbach", "Gladbach"];
  for (const a of names) for (const b of names) assert.ok(sameClub(a, b), `${a} ~ ${b}`);
  assert.equal(sameClub("Borussia Dortmund", "Borussia M'gladbach"), false);
  assert.equal(sameClub("Schalke 04", "FC Schalke 04"), true);
});
