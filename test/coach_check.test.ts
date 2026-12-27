import { test } from "node:test";
import assert from "node:assert/strict";
import { coachFromProps, samePerson } from "../src/pipeline/coachCheck.ts";

test("doc HLV va so ten", () => {
  assert.deepEqual(coachFromProps({ squad: [{ title: "coach", members: [{ name: "A B", cname: "Spain" }] }] }), { name: "A B", country: "Spain" });
  assert.equal(coachFromProps({}), null);
  assert.ok(samePerson("Beñat San José", "Benat San Jose Gil"));
  assert.ok(!samePerson("Luis García", "Luis Enrique"));
});
