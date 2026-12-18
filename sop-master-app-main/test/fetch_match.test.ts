import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchSingleMatchDetails } from "../scripts/step1-fetch-raw-xg-fotmob.ts";

const page = (props: unknown) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: props } })}</script>`;
async function withFetch(impl: (u: string) => Response, fn: (calls: string[]) => Promise<void>) {
  const orig = globalThis.fetch, calls: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => { calls.push(String(u)); return impl(String(u)); }) as typeof fetch;
  try { await fn(calls); } finally { globalThis.fetch = orig; }
}

test("trang tai duoc nhung khong co xG -> tra 0/0 (khong phai bi chan), khong goi API, van goi onProps", async () => {
  let got = 0;
  await withFetch(() => new Response(page({ content: {} })), async (calls) => {
    const d = await fetchSingleMatchDetails(1, "/matches/a-vs-b/x#1", () => { got++; });
    assert.ok(d && d.homeXg === 0 && d.awayXg === 0);
    assert.equal(calls.length, 1); assert.equal(got, 1);
  });
});
test("trang 404 -> 0/0 (khong co du lieu); 403 -> thu API roi null (tinh la bi chan)", async () => {
  await withFetch(() => new Response("", { status: 404 }), async (calls) => { const d = await fetchSingleMatchDetails(1, "/matches/a-vs-b/x"); assert.ok(d); assert.equal(calls.length, 1); });
  await withFetch(() => new Response("", { status: 403 }), async (calls) => { assert.equal(await fetchSingleMatchDetails(1, "/matches/a-vs-b/x"), null); assert.equal(calls.length, 2); });
});
