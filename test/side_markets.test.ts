// Keo phu (goc, the), phong do, bien dong: cot API, migration, du phong khi chua chay migration, du 6 ngon ngu.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleApi, buildMatchesUrl, COLUMNS_FOR_TEST } from "../src/matchesApi.ts";

const SIDE = ["corner_handicap_line", "corner_odds_home", "card_ou_line", "form_home", "form_away_ga", "odds_movement"];
const ENV = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "k", ASSETS: { fetch: async () => new Response("") } };

test("API chon them cot keo phu; migration dinh nghia du cot do trong view", () => {
  for (const c of SIDE) assert.ok(COLUMNS_FOR_TEST.split(",").includes(c), c);
  const sql = readFileSync(new URL("../supabase/migrations/20261201002000_side_markets.sql", import.meta.url), "utf-8");
  assert.match(sql, /drop\s+view\s+if\s+exists\s+v_public_matches\s*;/i);
  for (const c of COLUMNS_FOR_TEST.split(",")) assert.ok(new RegExp("\\b" + c + "\\b").test(sql) || !SIDE.concat(["corner_odds_away", "corner_ou_line", "corner_odds_over", "corner_odds_under", "card_odds_over", "card_odds_under", "form_home_gf", "form_home_ga", "form_away_gf"]).includes(c), c);
});

test("view chua co cot keo phu (HTTP 400): API doc lai nhom cot cu, khong loi", async () => {
  const urls: string[] = [];
  const f = (async (u: string) => { urls.push(String(u)); return urls.length === 1 ? new Response("{}", { status: 400 }) : new Response(JSON.stringify([{ match_id: "a" }]), { status: 200 }); }) as unknown as typeof fetch;
  const r = await handleApi(new Request("https://h/api/matches?date=20261219"), ENV, f);
  assert.equal(r.status, 200);
  assert.equal(urls.length, 2);
  assert.ok(urls[0].includes("cards_actual") && urls[1].includes("odds_movement") && !urls[1].includes("cards_actual"), "bo cot the/goc that truoc, giu keo phu");
  assert.equal((await r.json() as { count: number }).count, 1);
  assert.ok(!buildMatchesUrl("https://x.supabase.co", "20261219", false).includes("form_home"));
});

test("chua chay ca hai migration (400 hai lan): bo dan den nhom cot cu", async () => {
  const urls: string[] = [];
  const f = (async (u: string) => { urls.push(String(u)); return urls.length <= 2 ? new Response("{}", { status: 400 }) : new Response(JSON.stringify([{ match_id: "a" }]), { status: 200 }); }) as unknown as typeof fetch;
  const r = await handleApi(new Request("https://h/api/matches?date=20261219"), ENV, f);
  assert.equal(r.status, 200); assert.equal(urls.length, 3);
  assert.ok(!urls[2].includes("odds_movement") && !urls[2].includes("cards_actual"));
});

test("chu moi co du 6 ngon ngu", async () => {
  const code = readFileSync(new URL("../public/lib.js", import.meta.url), "utf-8");
  const mod = { exports: {} as Record<string, any> };
  new Function("module", "exports", code)(mod, mod.exports);
  const S = mod.exports;
  const keys = ["colSide", "btnCorner", "btnCard", "btnForm", "btnMove", "formLegend", "moveTitle", "sideHome", "sideAway", "sideOver", "sideUnder", "formGf", "formGa", "moveOpen", "moveNow", "moveChg", "finished", "secFull"];
  for (const k of keys) for (const l of ["en", "fr", "es", "de", "it", "vi"]) assert.ok(S.T[k] && S.T[k][l], `${k}.${l}`);
  assert.notEqual(S.T.btnCorner.fr + S.T.btnCorner.de + S.T.btnCorner.es, S.T.btnCorner.en.repeat(3));
});
