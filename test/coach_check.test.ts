import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { staffPathFrom, managersFrom } from "../src/pipeline/coachLookup.ts";
import { coachFromProps, samePerson, teamOf } from "../src/pipeline/coachCheck.ts";

test("doc HLV va so ten", () => {
  assert.deepEqual(coachFromProps({ squad: [{ title: "coach", members: [{ name: "A B", cname: "Spain" }] }] }), { name: "A B", country: "Spain" });
  assert.equal(coachFromProps({}), null);
  assert.ok(samePerson("Beñat San José", "Benat San Jose Gil"));
  assert.ok(!samePerson("Luis García", "Luis Enrique"));
});

test("ten viet khac va CLB gan giong", () => {
  for (const [a, b] of [["Lee-Roy Echteld", "Leeroy Echteld"], ["Hansi Flick", "Hans-Dieter Flick"], ["Adi Hutter", "Adolf Hütter"], ["Levan Korghalidze", "Levan Korgalidze"]]) assert.ok(samePerson(a, b), a);
  assert.ok(!samePerson("Gary O'Neil", "Sone Aluko"));
  assert.equal(teamOf([{ id: 1, name: "Lille" }], "Lillestroem"), null);
  assert.equal(teamOf([{ id: 2, name: "Manchester City" }], "Man City")?.id, 2);
});

test("dong HLV", () => {
  assert.ok(samePerson("Bjarte Lunde Aarsheim / Morten Jensen", "Morten Jensen"));
  assert.equal(coachFromProps({ s: [{ title: "coach", members: [{ name: "A B" }, { name: "C D" }] }] })?.name, "A B / C D");
});

test("Transfermarkt: HTML that", () => {
  const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");
  assert.equal(staffPathFrom(fx("tm-search.html"), "Pascal Jansen", "Feyenoord"), "/feyenoord/mitarbeiter/verein/234");
  assert.equal(staffPathFrom(fx("tm-search.html"), "Pascal Jansen", "Ajax"), null);
  assert.deepEqual(managersFrom(fx("tm-staff.html")), [{ name: "Pascal Jansen", since: "2026-12-25" }]);
});
