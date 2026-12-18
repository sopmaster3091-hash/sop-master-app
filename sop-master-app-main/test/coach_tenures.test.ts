import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../supabase/migrations/", import.meta.url);

test("migration coach_tenures: chay lai khong loi, khoa ngoai toi clubs, chi service_role", () => {
  const f = readdirSync(dir).find((x) => x.includes("coach_tenures"))!;
  assert.ok(f);
  const sql = readFileSync(new URL(f, dir), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(sql, /create table if not exists coach_tenures/i);
  assert.match(sql, /references clubs\(club_id\)/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /grant all on coach_tenures to service_role/i);
  assert.doesNotMatch(sql, /\banon\b/i);
  assert.match(sql, /end_date is null or end_date >= start_date/i);
});
