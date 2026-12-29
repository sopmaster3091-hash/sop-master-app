import test from "node:test";
import assert from "node:assert/strict";
import { h2hMatrix3D } from "../engine/h2h3d.ts";
import { wpf } from "../engine/context.ts";
import { parseWeather } from "../src/pipeline/g3inputs.ts";
import { tokensFromHourly } from "../src/pipeline/weather.ts";
import { careerOf } from "../src/pipeline/h2hContext.ts";

test("CT3: vi du dac ta: NetDiff +0.8, chieu 3 = -0.125", () => {
  const views = ["2026-01-01", "2025-06-01", "2025-01-01"].map((date) => ({ date, homeGoals: 1, awayGoals: 0 }));   // can tu 3 lan gap
  const m = h2hMatrix3D(views, null, { homeWins: 2, draws: 3, awayWins: 3 })!;
  assert.ok(Math.abs(m.impact - (0.05 * 1 - 0.03 * 0.125)) < 1e-9);
  assert.equal(careerOf([{ coach_a_key: "luciano-spalletti", coach_b_key: "unai-emery", a_wins: 4, draws: 1, b_wins: 1 }], "Unai Emery", "Luciano Spalletti")!.homeWins, 1);
});

test("CT9: bac thoi tiet", () => {
  const time = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 11, 25, 12 + i)).toISOString().slice(0, 13) + ":00");
  const fill = (v: number) => time.map(() => v);
  const h = { time, precipitation: fill(3), snowfall: fill(0), wind_gusts_10m: fill(55), temperature_2m: fill(8), snow_depth: fill(0) };
  const tok = tokensFromHourly(h, "2026-12-26T12:30:00Z")!;
  assert.equal(tok, "RAIN_MODERATE,WIND,BAD_PITCH");
  assert.ok(Math.abs(wpf(parseWeather(tok)!) - 0.83) < 1e-9);
});

test("CT3 chieu 2: ngay nham chuc phai lay tu clubMeta (loadClubs khong co coach_since)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/pipeline/baseline.ts", import.meta.url), "utf8");
  assert.ok(src.includes("coachOf.get(hid)?.coach_since ??"));
});
