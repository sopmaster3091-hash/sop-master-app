import { test } from "node:test";
import assert from "node:assert/strict";
import { learnCoefs, STEP } from "../src/pipeline/learnCoefs.ts";
import { absenceImpact, DEFAULT_COEFS } from "../engine/rqi.ts";
import { dueBlock } from "../src/coefRuns.ts";
import { handleDuyet } from "../src/duyet.ts";
import type { Row } from "../src/pipeline/ct7.ts";

// Moi tran 2 luot doi; cu 3 luot co 1 luot vang ST va that su giam 20% xG.
const rows: Row[] = Array.from({ length: 1200 }, (_, i) => {
  const out = i % 3 === 0 ? 1 : 0;
  return { match: `m${Math.floor(i / 2)}`, date: new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 2) * 3600000).toISOString(),
    att: -0.2 * out, dfn: 0, byRole: [0, 0, 0, 0, 0, out], byPart: [0, 0, 0], tired: 0, lfi: null };
});

test("tu hoc: doi toi da 1 diem % khi du doan tot hon", () => {
  const r = learnCoefs(rows, DEFAULT_COEFS);
  assert.ok(r.changed);
  assert.ok(Math.abs(r.coefs.att.ST - (DEFAULT_COEFS.att.ST + STEP)) < 1e-9);
  assert.equal(r.coefs.att.CM, DEFAULT_COEFS.att.CM);
});

test("tu hoc: chua du du lieu cu thi giu nguyen", () => {
  assert.equal(learnCoefs(rows.slice(0, 300), DEFAULT_COEFS).changed, false);
});

test("bo dem: chi chay khi qua moc 100 moi", () => {
  assert.equal(dueBlock(88, 0), null);
  assert.equal(dueBlock(100, 0), 1);
  assert.equal(dueBlock(199, 1), null);
});

test("duyet: mo link khong ghi gi, sai ma bi tu choi, bam OK moi ap dung", async () => {
  const writes: string[] = [];
  const fake = (async (_u: string, init: RequestInit = {}) => {
    if (init.method === "PATCH") writes.push(String(init.body));
    return new Response(JSON.stringify([{ id: 1, status: "cho_duyet", token: "abc", report: "x" }]));
  }) as typeof fetch;
  const env = { SUPABASE_URL: "http://s", SUPABASE_SERVICE_KEY: "k" }, url = "http://w/api/duyet?id=1&t=";
  assert.equal((await handleDuyet(new Request(`${url}abc`), env, fake)).status, 200);
  assert.equal((await handleDuyet(new Request(`${url}sai`), env, fake)).status, 404);
  assert.equal(writes.length, 0);
  await handleDuyet(new Request(`${url}abc`, { method: "POST", body: new URLSearchParams({ chon: "ok" }) }), env, fake);
  assert.match(writes[0], /"da_duyet","applied":true/);
});

test("vang thu mon: doi thu duoc cong xG", () => {
  assert.deepEqual(absenceImpact(["GK"]), { att: 1, def: 1.05 });
});
