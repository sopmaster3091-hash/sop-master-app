import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ClubMatcher, normalizeName } from "../src/clubMatch.ts";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf-8");
const clubs = [...read("../supabase/seed/20261201000200_seed_clubs.sql").matchAll(/^\('([^']+)','((?:[^']|'')+)','\w+',array\[([^\]]*)\]/gm)]
  .map((m) => ({ club_id: m[1], club_name: m[2].replace(/''/g, "'"), competition_tags: [...m[3].matchAll(/'(\w+)'/g)].map((x) => x[1]) }));
const variants = JSON.parse(read("./data/club_variants.json")) as Record<string, string[]>;
const aliases: Record<string, string> = {};
for (const x of read("../supabase/migrations/20261201001000_team_aliases_sources.sql").matchAll(/\('((?:[^']|'')+)', '([\w-]+)', 'nguon'\)/g)) aliases[x[1].replace(/''/g, "'")] = x[2];

test("du 166 CLB: ten chuan + moi ten nguon da biet deu ghep ra DUNG CLB (voi bang team_aliases tu migration)", () => {
  assert.equal(clubs.length, 166);
  const m = new ClubMatcher(clubs as never, aliases);
  const bad: string[] = [];
  for (const c of clubs) for (const n of [c.club_name, ...(variants[c.club_id] ?? [])]) for (const tag of c.competition_tags) {
    const r = m.match(n, tag); if (r !== c.club_id) bad.push(`${c.club_id} "${n}" [${tag}] -> ${r}`);
  }
  assert.deepEqual(bad, []);
});

test("khong co 2 CLB trung ten chuan hoa, va khong alias nao tro hai CLB khac nhau", () => {
  const canon = new Map<string, string>();
  for (const c of clubs) { const k = normalizeName(c.club_name).join(" "); assert.ok(!canon.has(k), `trung ten chuan: ${c.club_name}`); canon.set(k, c.club_id); }
  const seen = new Map<string, string>();
  for (const [a, id] of Object.entries(aliases)) {
    assert.ok(clubs.some((c) => c.club_id === id), `alias ${a} tro toi club_id khong ton tai: ${id}`);
    const k = normalizeName(a).join(" ");
    assert.ok(!canon.has(k) || canon.get(k) === id, `alias ${a} trung ten chuan cua CLB khac`);
    assert.ok(!seen.has(k) || seen.get(k) === id, `alias ${a} xung dot`);
    seen.set(k, id);
  }
});

test("khong ghep bua: doi tre, doi du bi, doi nu, ten la deu phai la null (de vao team_aliases_pending)", () => {
  const m = new ClubMatcher(clubs as never, aliases);
  const cases: [string, string][] = [["Paris Zorro", "LIGUE_1"], ["Real Madrid Castilla", "LALIGA"], ["Arsenal U21", "EPL"], ["Chelsea Women", "EPL"], ["Barcelona B", "LALIGA"], ["Juventus Next Gen", "SERIE_A"], ["Bayern Munich II", "BUNDESLIGA"], ["Ten Khong Ton Tai", "EPL"]];
  for (const [n, l] of cases) assert.equal(m.match(n, l), null, n);
});
