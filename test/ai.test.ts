import { test } from "node:test";
import assert from "node:assert/strict";
import { newsUrl, parseAbsences, parseTexts, runAiJob } from "../src/ai/notes.ts";

test("duong dan ban tin LiveScore", () => {
  assert.equal(newsUrl("Aston Villa", new Date("2026-12-29T08:00:00Z")), "https://www.livescore.com/en/news/football/team/aston-villa/daily/tuesday-aston-villa-daily-news-20261229/");
});

test("chi giu ten co trong bai", () => {
  const out = parseAbsences('{"vang":[{"ten":"Amadou Onana","trang_thai":"vang"},{"ten":"Ten Bia","trang_thai":"vang"}]}', "Emery is without Amadou Onana");
  assert.deepEqual(out.map((p) => p.ten), ["Amadou Onana"]);
});

test("moi luot mot viec; khong co AI thi bo qua", async () => {
  const saved: string[] = [];
  const f = (async (u: string, init: RequestInit = {}) => {
    if (init.method === "POST") { saved.push(String(init.body)); return new Response(""); }
    if (u.includes("v_public_matches")) return new Response(JSON.stringify([{ match_id: "a", match_title: "Arsenal vs Everton" }, { match_id: "b", match_title: "A vs B" }]));
    if (u.includes("ai_notes")) return new Response("[]");
    return new Response("<h1>News</h1> Saka is out");
  }) as typeof fetch;
  const env = { SUPABASE_URL: "http://s", SUPABASE_SERVICE_KEY: "k", AI: { run: async () => ({ response: '{"vang":[{"ten":"Saka","trang_thai":"vang"}]}' }) } };
  assert.equal(await runAiJob(env, new Date("2026-12-30T10:00:00Z"), f), "tin:a");
  assert.equal(saved.length, 1);
  assert.equal(await runAiJob({}, new Date(), f), null);
});

test("giai thich du 6 ngon ngu; cau tra loi hong thi de trong", () => {
  const all = { en: "a", fr: "b", es: "c", de: "d", it: "e", vi: "f" };
  assert.deepEqual(parseTexts(`x ${JSON.stringify(all)}`), all);
  assert.deepEqual(parseTexts("khong phai JSON"), {});
});
