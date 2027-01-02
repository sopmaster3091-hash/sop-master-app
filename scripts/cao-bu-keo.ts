// --check: chi doc database, ghi missing=true/false. Khong co --check: cao lai va chi dien loai keo dang thieu.
import { appendFileSync, writeFileSync } from "node:fs";
import { henBuKeo } from "../src/bukeo.ts";
import { SupabaseRepo } from "../src/repo.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { liveSource, dailyLimitOf } from "../src/pipeline/sources.ts";
import { ApiBudget } from "../src/pipeline/apiBudget.ts";
import { FixtureLocator } from "../src/pipeline/fixtureLocator.ts";
import { pickOpeningOdds } from "../src/pipeline/openingOdds.ts";
import { flushUsage } from "../src/pipeline/providers.ts";
import { missingGroups, refillColumns, ODDS_COLUMNS } from "../src/pipeline/oddsRefill.ts";
import { scanWindowUtc, seasonStartYearUtc } from "../src/time.ts";
import { loadSideHave, missingSide, refillSide, SIDE_LABELS } from "../src/pipeline/sideRefill.ts";
import { SupabaseSideDb } from "../src/pipeline/sideMarkets.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
const base = `${e.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/baseline_scans`;
const headers = { apikey: e.SUPABASE_SERVICE_KEY, authorization: `Bearer ${e.SUPABASE_SERVICE_KEY}`, "content-type": "application/json" };
const now = new Date(), win = scanWindowUtc(now);
// Chi tran chua da trong ngay UTC dang quet (cung cua so voi GD1).
const q = new URLSearchParams([["select", ["match_id", "match_title", "kickoff_time_gmt7", "league_code", "league_name", "home_team", "away_team", "odds_bookmaker_opening", "odds_opening_at", ...ODDS_COLUMNS].join(",")],
  ["kickoff_time_gmt7", `gte.${new Date(Math.max(win.fromMs, now.getTime())).toISOString()}`], ["kickoff_time_gmt7", `lt.${new Date(win.toMs).toISOString()}`], ["limit", "500"]]);
const r = await fetch(`${base}?${q}`, { headers });
if (!r.ok) throw new Error(`doc baseline_scans: ${r.status} ${await r.text()}`);
const rows = (await r.json()) as any[];
const lack = rows.filter((x) => missingGroups(x).length);
console.log(`Keo GD1: ${rows.length} tran, thieu ${lack.length}`);
for (const x of lack) console.log(`  ${x.match_title}: thieu ${missingGroups(x).join(", ")}`);
// Keo goc: loi doc thi bo qua, khong duoc lam hong cao bu keo chinh.
let have: Awaited<ReturnType<typeof loadSideHave>> | null = null;
try { have = await loadSideHave(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY, rows.map((x) => x.match_id)); }
catch (x) { console.log(`Keo goc: bo qua (${x instanceof Error ? x.message : x})`); }
const lackSide = have ? rows.filter((x) => missingSide(have!.get(x.match_id)).length) : [];
console.log(`Keo goc: thieu ${lackSide.length} tran`);
for (const x of lackSide) console.log(`  ${x.match_title}: thieu ${missingSide(have!.get(x.match_id)).map((c) => SIDE_LABELS[c]).join(", ")}`);
if (process.argv.includes("--check")) {
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, `missing=${lack.length > 0 || lackSide.length > 0}\n`);
  // --hen: thieu keo thi hen Worker goi lai sau 30 phut.
  if (process.argv.includes("--hen") && (lack.length > 0 || lackSide.length > 0)) {
    await henBuKeo({ url: e.SUPABASE_URL, key: e.SUPABASE_SERVICE_KEY }, now);
    console.log("Da hen cao bu sau 30 phut");
  }
  process.exit(0);
}
if (lackSide.length) {
  try {
    const g = await refillSide({ repo: new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), db: new SupabaseSideDb(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), now, toMs: win.toMs, have: have! });
    console.log(`Cao bu keo goc: ghi ${g.corners} tran`);
    for (const n of g.notes) console.log(`  ${n}`);
  } catch (x) { console.log(`Cao bu keo goc: LOI ${x instanceof Error ? x.message : x}`); }
}
if (!lack.length) process.exit(0);
const odds = liveSource(e);
if (!odds) throw new Error("khong co nguon keo");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const matcher = new ClubMatcher(await repo.loadClubs(), await repo.loadAliases());
const loc = new FixtureLocator(repo, odds, matcher, e.SEASON || seasonStartYearUtc(now), await ApiBudget.create(repo, odds, now, dailyLimitOf(e, 5000), 0));
const still: string[] = [];
for (const row of lack) {
  try {
    const fx = await loc.locate(row);
    const books = fx ? await loc.oddsFor(row, fx.provider_fixture_id) : null;
    const o = books ? pickOpeningOdds(books) : null;
    const cols = o ? refillColumns(row, o, new Date().toISOString()) : {};
    if (Object.keys(cols).length) {
      const w = await fetch(`${base}?match_id=eq.${encodeURIComponent(row.match_id)}`, { method: "PATCH", headers: { ...headers, prefer: "return=minimal" }, body: JSON.stringify(cols) });
      if (!w.ok) throw new Error(`ghi: ${w.status} ${await w.text()}`);
      Object.assign(row, cols);
    }
  } catch (x) { console.log(`  ${row.match_title}: LOI ${x instanceof Error ? x.message : x}`); }
  const left = missingGroups(row);
  if (left.length) still.push(`- ${row.match_title}: ${left.join(", ")}`);
}
await flushUsage(repo, [odds], now);
console.log(`Cao bu xong: du them ${lack.length - still.length} tran, con thieu ${still.length}`);
if (still.length) {
  writeFileSync("odds-alert.txt", `Da cao bu sau 30 phut, van thieu:\n${still.join("\n")}\n`);
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "odds_alert=true\n");
}
