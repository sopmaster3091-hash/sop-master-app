import { test } from "node:test";
import assert from "node:assert/strict";
import { isYyyymmdd, windowDayUtc } from "../src/time.ts";
import { buildMatchesUrl, handleApi } from "../src/matchesApi.ts";
import type { Env } from "../src/matchesApi.ts";

const env: Env = { SUPABASE_URL: "https://x.supabase.co/", SUPABASE_ANON_KEY: "anon", ASSETS: { fetch: async () => new Response("") } };

test("ngay bong da = ngay UTC, chi doi qua 00:00 UTC", () => {
  assert.equal(windowDayUtc(new Date("2026-12-11T23:00:00Z")), "20261211");
  assert.equal(windowDayUtc(new Date("2026-12-12T00:00:00Z")), "20261212");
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

test("API /api/matches: loc theo ngay bong da UTC (Match_ID); mac dinh la ngay cua cua so; khong con tham so day", async () => {
  let seen = "";
  const f: typeof fetch = async (input) => { seen = String(input); return new Response("[]", { status: 200 }); };
  await handleApi(new Request("https://a/api/matches?date=20261208"), env, f);
  assert.ok(seen.includes("match_id=like.20261208_*") || seen.includes("match_id=like.20261208_%2A"));
  assert.ok(!seen.includes("kickoff_time_gmt7=gte"));
  await handleApi(new Request("https://a/api/matches"), env, f);
  assert.ok(seen.includes(`like.${windowDayUtc()}_`));
});

test("API /api/week: tong net_pnl_coin (da gom ky so) cua tuan dang chay 06:00 thu Sau - 06:00 thu Sau, kem rieng ky so; lui ve khi view chua co cot ky so", async () => {
  const { buildWeekUrl } = await import("../src/matchesApi.ts");
  const u = new URL(buildWeekUrl("https://x.supabase.co/", "2026-12-24T23:00:00.000Z", "2026-12-31T23:00:00.000Z"));
  assert.equal(u.pathname, "/rest/v1/v_public_matches");
  assert.deepEqual(u.searchParams.getAll("kickoff_time_gmt7"), ["gte.2026-12-24T23:00:00.000Z", "lt.2026-12-31T23:00:00.000Z"]);
  assert.equal(u.searchParams.get("ft_score_actual"), "not.is.null"); assert.equal(u.searchParams.get("select"), "match_id,net_pnl_coin,tier4_score_result_pnl");
  const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "k", ASSETS: undefined } as unknown as Env;
  const calls: string[] = [];
  const ok = async (url: string | URL | Request) => { calls.push(String(url)); return new Response(JSON.stringify([{ match_id: "a", net_pnl_coin: 25.5, tier4_score_result_pnl: 40 }, { match_id: "b", net_pnl_coin: "-50", tier4_score_result_pnl: -5 }, { match_id: "c", net_pnl_coin: 10, tier4_score_result_pnl: null }])); };
  const j = await (await handleApi(new Request("https://app/api/week"), env, ok as typeof fetch)).json() as { net: number; score_net: number; matches: number; label: string };
  assert.equal(j.net, -14.5); assert.equal(j.score_net, 35); assert.equal(j.matches, 3); assert.match(j.label, /^\d\d\/\d\d–\d\d\/\d\d$/);
  // view chua co cot tier4_score_result_pnl (400): thu lai khong co cot do
  let n = 0;
  const legacy = async (url: string | URL | Request) => { n++; return String(url).includes("tier4_score_result_pnl") ? new Response("{}", { status: 400 }) : new Response(JSON.stringify([{ match_id: "a", net_pnl_coin: 5 }])); };
  const k = await (await handleApi(new Request("https://app/api/week"), env, legacy as typeof fetch)).json() as { net: number; score_net: number };
  assert.equal(n, 2); assert.equal(k.net, 5); assert.equal(k.score_net, 0);
});
