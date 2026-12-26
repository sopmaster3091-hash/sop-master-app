import { test } from "node:test";
import assert from "node:assert/strict";
import { lockMail } from "../src/lockAlert.ts";

test("mail bao khoa: co ten khoa, gio VN, ly do va cach go", () => {
  const t = lockMail([{ flag: "E17_LOCK", reason: "vach do", set_at: "2026-12-20T23:05:00Z", details: { match_id: "m1" } }]);
  for (const s of ["E17_LOCK", "2026-12-21 06:05", "vach do", "m1", "mo-khoa-e17"]) assert.ok(t.includes(s), s);
});
