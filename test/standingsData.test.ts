// Bo du lieu bang xep hang da nap: kiem tra nhat quan (khong kiem tra do moi cua nguon).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateStandings } from "../scripts/load-standings.ts";
import type { StandingsFile } from "../scripts/load-standings.ts";

const file = JSON.parse(readFileSync(new URL("../data/standings-20261214.json", import.meta.url), "utf-8")) as StandingsFile;
const seedClubs = readFileSync(new URL("../supabase/seed/20261201000200_seed_clubs.sql", import.meta.url), "utf-8");
const clubIds = new Set([...seedClubs.matchAll(/^\s*\('([^']+)',\s*'/gm)].map((m) => m[1]));
const sql = readFileSync(new URL("../supabase/seed/20261201001800_seed_standings_20261214.sql", import.meta.url), "utf-8");

test("du lieu bang xep hang: 8 giai, dung so doi, cac phep kiem tra cheo deu dat", () => {
  assert.deepEqual(file.competitions.map((c) => c.league_code), ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "C1", "C2", "C3"]);
  assert.deepEqual(validateStandings(file), []);
});

test("moi team_id co trong seed clubs (khoa ngoai) va SQL khop JSON", () => {
  for (const c of file.competitions) {
    for (const r of c.rows) assert.ok(clubIds.has(r.team_id), `${c.league_code}: ${r.team_id} khong co trong clubs`);
    const n = [...sql.matchAll(new RegExp(`\\('${c.league_code}','2026','`, "g"))].length;
    assert.equal(n, c.rows.length, `${c.league_code}: SQL co ${n} dong`);
  }
  assert.equal([...sql.matchAll(/\('(?:EPL|LALIGA|SERIE_A|BUNDESLIGA|LIGUE_1|C1|C2|C3)','2026'/g)].length, 20 * 3 + 18 * 2 + 36 * 3);
});

test("validateStandings bat loi nhap lieu", () => {
  const bad = structuredClone(file);
  bad.competitions[0].rows[0].points += 1;      // 3W+D lech
  bad.competitions[1].rows[3].gf += 1;          // tong ban thang != tong ban thua
  bad.competitions[2].rows.pop();               // thieu doi
  const errs = validateStandings(bad);
  assert.ok(errs.some((e) => /3W\+D/.test(e)));
  assert.ok(errs.some((e) => /tong ban thang/.test(e)));
  assert.ok(errs.some((e) => /SERIE_A: 19 doi/.test(e)));
});

test("C3 chi co 6 tran league phase; C1/C2 la 8", () => {
  const by = Object.fromEntries(file.competitions.map((c) => [c.league_code, c]));
  assert.equal(by.C3.season_matches, 6); assert.equal(by.C1.season_matches, 8); assert.equal(by.C2.season_matches, 8);
});
