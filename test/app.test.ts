import { test } from "node:test";
import assert from "node:assert/strict";
import { todayGmt7, isYyyymmdd } from "../src/time.ts";
import { buildMatchesUrl, handleApi } from "../src/matchesApi.ts";
import type { Env } from "../src/matchesApi.ts";

const env: Env = { SUPABASE_URL: "https://x.supabase.co/", SUPABASE_ANON_KEY: "anon", ASSETS: { fetch: async () => new Response("") } };

test("ngay GMT+7: 17:30 UTC ngay 5/12 la 00:30 ngay 6/12", () => {
  assert.equal(todayGmt7(new Date("2026-12-05T17:30:00Z")), "20261206");
  assert.equal(todayGmt7(new Date("2026-12-05T16:59:00Z")), "20261205");
  assert.ok(isYyyymmdd("20261206") && !isYyyymmdd("2026-12-06"));
});

test("URL doc view v_public_matches co loc theo ngay va khong lo cot noi bo", () => {
  const u = buildMatchesUrl("https://x.supabase.co/", "20261206");
  assert.ok(u.startsWith("https://x.supabase.co/rest/v1/v_public_matches?"));
  assert.ok(decodeURIComponent(u).includes("match_id=like.20261206_*"));
  for (const bad of ["payload", "lock_snapshot", "service"]) assert.ok(!u.includes(bad));
  assert.throws(() => buildMatchesUrl("https://x.supabase.co", "2026-12-06"));
});

test("API: health, ngay sai 400, chi GET, khong co duong dan 404", async () => {
  const h = await handleApi(new Request("https://a/api/health"), env);
  const hj = (await h.json()) as { ok: boolean; has_supabase: boolean };
  assert.equal(hj.ok, true);
  assert.equal(hj.has_supabase, true);
  assert.equal((await handleApi(new Request("https://a/api/matches?date=abc"), env)).status, 400);
  assert.equal((await handleApi(new Request("https://a/api/matches", { method: "POST" }), env)).status, 405);
  assert.equal((await handleApi(new Request("https://a/api/xyz"), env)).status, 404);
});

test("API matches: chuyen tiep Supabase bang khoa anon, tra dung so luong; Supabase loi thi 502", async () => {
  let seen: { url: string; key: string | null } = { url: "", key: null };
  const ok: typeof fetch = async (input, init) => {
    seen = { url: String(input), key: new Headers(init?.headers).get("apikey") };
    return new Response(JSON.stringify([{ match_id: "20261206_EPL_a_b" }, { match_id: "20261206_EPL_c_d" }]), { status: 200 });
  };
  const r = await handleApi(new Request("https://a/api/matches?date=20261206"), env, ok);
  const j = (await r.json()) as { count: number; date: string };
  assert.equal(j.count, 2);
  assert.equal(j.date, "20261206");
  assert.equal(seen.key, "anon");
  const bad: typeof fetch = async () => new Response("{}", { status: 500 });
  assert.equal((await handleApi(new Request("https://a/api/matches?date=20261206"), env, bad)).status, 502);
  const noEnv = { ...env, SUPABASE_URL: "" };
  assert.equal((await handleApi(new Request("https://a/api/matches?date=20261206"), noEnv)).status, 500);
});

import { supabaseAuthHeaders } from "../src/keys.ts";
test("khoa Supabase: JWT cu gui ca apikey va Authorization; khoa moi sb_ chi gui apikey", () => {
  assert.deepEqual(supabaseAuthHeaders("eyJabc"), { apikey: "eyJabc", authorization: "Bearer eyJabc" });
  assert.deepEqual(supabaseAuthHeaders("sb_publishable_xyz"), { apikey: "sb_publishable_xyz" });
});
