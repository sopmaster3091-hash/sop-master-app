import { test } from "node:test";
import assert from "node:assert/strict";
import { coachFromSquadHtml, mergeXg } from "../src/pipeline/backup.ts";

const P = (team: string, opponent: string, date: string, xg = 9) => ({ team, opponent, date, xg, xga: 9, spXg: null, spXga: null });
const L = (team: string, opponent: string, date: string, xg: number | null = 1) => ({ team, opponent, date, xg, xga: xg, gf: 3, ga: 3 });

test("hai doi cua mot tran luon cung mot nguon", () => {
  const primary = [P("A", "B", "2026-12-01"), P("B", "A", "2026-12-01"), P("A", "B", "2026-12-08"), P("A", "B", "2026-12-15")];
  const backup = [L("A", "B", "2026-12-01"), L("B", "A", "2026-12-01"), L("A", "B", "2026-12-08"), L("B", "A", "2026-12-08"), L("A", "B", "2026-12-15", null), L("B", "A", "2026-12-15")];
  const { rows } = mergeXg(primary, backup);
  const at = (d: string) => rows.filter((r) => r.date === d).map((r) => r.xg).sort();
  assert.deepEqual(at("2026-12-01"), [9, 9]);   // chinh du hai doi
  assert.deepEqual(at("2026-12-08"), [1, 1]);   // chinh co mot doi -> LiveScore ca hai
  assert.deepEqual(at("2026-12-15"), [3, 3]);   // moi nguon mot doi -> ban thang
});
test("doi ngoai danh sach chi can dong cua doi trong danh sach", () => {
  assert.equal(mergeXg([P("A", "Ngoai", "2026-12-01")], []).rows.length, 1);
});
test("doc ten HLV tu trang Squad, sai mau thi null", () => {
  assert.equal(coachFromSquadHtml("<h2>Coach</h2><p>Mikel Arteta</p><span>Spain</span><h2>Goalkeepers</h2>"), "Mikel Arteta");
  assert.equal(coachFromSquadHtml("<a>Coach</a><a>News</a>"), null);
});
test("LiveScore khong co tran do thi giu so nguon chinh", () => {
  const out = mergeXg([P("A", "B", "2026-10-01"), P("B", "C", "2026-10-20")], []);
  assert.equal(out.rows.length, 2);
});
test("dong HLV: ghi ca hai ten", () => {
  assert.equal(coachFromSquadHtml("<b>Coach</b><p>Morten Jensen</p><i>Norway</i><p>Bjarte Lunde Aarsheim</p><i>Norway</i><h2>Goalkeepers</h2>"), "Morten Jensen / Bjarte Lunde Aarsheim");
});
