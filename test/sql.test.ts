// Bao ve loi "chay lai SQL bi loi": moi file dinh nghia view v_public_matches phai xoa view cu truoc,
// vi Postgres khong cho "create or replace view" bo bot cot cua view da co.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const dir = new URL("../supabase/migrations/", import.meta.url);

test("moi file tao view v_public_matches deu co drop view if exists truoc do", () => {
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
    const sql = readFileSync(new URL(f, dir), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "");
    const m = sql.match(/create\s+(or\s+replace\s+)?view\s+v_public_matches\b/i);
    if (!m) continue;
    const before = sql.slice(0, m.index);
    assert.match(before, /drop\s+view\s+if\s+exists\s+v_public_matches\s*;/i, `${f}: thieu drop view if exists`);
  }
});

test("khong co hai file migration trung so thu tu", () => {
  const nums = readdirSync(dir).filter((x) => x.endsWith(".sql")).map((x) => x.slice(0, 14));
  assert.equal(new Set(nums).size, nums.length, "trung so thu tu: " + nums.join(","));
});
