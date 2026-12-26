import { test } from "node:test";
import assert from "node:assert/strict";
import { fillWeather, weatherFromMatchProps } from "../src/pipeline/weather.ts";
import { SupabaseRepo } from "../src/repo.ts";

const p = (weather: unknown) => ({ content: { weather } });

test("thoi tiet: mua, tuyet, tanh, khong ro", () => {
  assert.equal(weatherFromMatchProps(p({ defaultDescription: "Light rain" })), "RAIN");
  assert.equal(weatherFromMatchProps(p({ description: "Rain and snow" })), "RAIN,SNOW");
  assert.equal(weatherFromMatchProps(p({ description: "Chance of showers", precipChance: 20 })), "NORMAL");
  assert.equal(weatherFromMatchProps(p({ description: "Cloudy" })), "NORMAL");
  assert.equal(weatherFromMatchProps(p({ temperature: 11 })), null);
  assert.equal(weatherFromMatchProps({}), null);
});

test("khong co tran sap da thi khong tai trang nao", async () => {
  const repo = { baselinesSince: async () => [], updateWeather: async () => assert.fail() };
  assert.equal(await fillWeather(repo, new Date(), (async () => assert.fail()) as never), 0);
});

test("GD3 doc duoc chi so the", async () => {
  let url = "";
  const repo = new SupabaseRepo("https://x.co", "k", (async (u: string) => { url = u; return new Response("[]"); }) as never);
  await repo.baselinesSince("a", "b");
  assert.match(url, /composite_card_risk_index/);
});
