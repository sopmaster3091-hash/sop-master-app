// Chay GD1 ngoai Worker (GitHub Actions hoac may cua ban): cung ma voi Worker, khong bi gioi han 10 ms CPU.
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY, FOOTBALL_DATA_TOKEN, LEAGUES, SEASON.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { EloTable } from "../src/pipeline/elo.ts";
import { SupabaseRepo } from "../src/repo.ts";
import { buildProviders } from "../src/pipeline/providers.ts";
import { parseCupIds, runBaseline } from "../src/pipeline/baseline.ts";
import { seasonStartYearUtc } from "../src/time.ts";
import { bongdaFeed, dailyLimitOf, h2hSource, h2hSupplement, liveSource } from "../src/pipeline/sources.ts";
import { DEFAULT_LEAGUES } from "../src/leagues.ts";
import { loadCardRisk } from "../src/pipeline/cardRisk.ts";
import { applyDcRho } from "../src/pipeline/rho.ts";
import { makeRefereeOf } from "../src/pipeline/refereeOf.ts";
import type { LeagueCode } from "../src/providers/types.ts";

const e = process.env;
console.log(`Dixon-Coles rho = ${applyDcRho(e)} (bien DC_RHO de doi; backtest: scripts/backtest-rho.ts)`);
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const providers = buildProviders({ FOOTBALL_DATA_TOKEN: e.FOOTBALL_DATA_TOKEN });
if (providers.length === 0) throw new Error("chua co khoa nguon du lieu (FOOTBALL_DATA_TOKEN)");
const now = new Date();
const leagues = (e.LEAGUES || DEFAULT_LEAGUES).split(",").map((s) => s.trim()).filter(Boolean) as LeagueCode[];
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
// Ke mo cua (1X2, chap, tai/xiu) cho the tran GD1: nguon free (ESPN) hoac API-Football neu co khoa. Lich su doi dau tu SportAPI neu co SPORTAPI_KEY, LiveScore bo sung.
const odds = liveSource(e) ?? undefined;
const h2h = h2hSource(e);
const elo = new EloTable(JSON.parse(readFileSync(new URL("../data/clubelo.json", import.meta.url), "utf8")));
const h2hExtra = h2hSupplement();   // LiveScore bo sung H2H
const extraSchedule = bongdaFeed(e) ?? undefined;   // BONGDAINFO=1: them lich/kèo tu BongdaInfo
let cardHistory: Awaited<ReturnType<NonNullable<typeof repo.loadCardHistory>>> = [];
try { cardHistory = await repo.loadCardHistory(new Date(now.getTime() - 365 * 86400000).toISOString().slice(0, 10)); console.log(`CCRI: ${cardHistory.length} tran trong match_card_history`); }
catch (x) { console.log(`CCRI: chua doc duoc match_card_history (${x instanceof Error ? x.message : x}); dung CSV football-data neu co`); }
const report = await runBaseline({ repo, providers, now, leagues, season: e.SEASON || seasonStartYearUtc(now), odds, h2h, h2hExtra, elo, extraSchedule, cardRiskFactory: (resolve) => loadCardRisk({ history: cardHistory, leagues, season: e.SEASON || seasonStartYearUtc(now), now, resolve, refereeOf: makeRefereeOf(h2hExtra, e.SEASON || seasonStartYearUtc(now), resolve) ?? undefined, log: console.log }), bongdaCupIds: parseCupIds(e.BONGDAINFO_CUP_IDS), dailyLimit: dailyLimitOf(e, 5000) });
console.log(JSON.stringify(report, null, 2));
// Thieu keo mo cua: ghi file thu bao, workflow se gui mail cho ban (G1 chi cao 1 lan, ban tu sua va cao thu cong).
const miss = report.openingOdds?.missingMatches ?? [];
if (miss.length) {
  const why = report.openingOdds?.stoppedEarly ? `\nDung som: ${report.openingOdds.stoppedEarly}` : "";
  writeFileSync("odds-alert.txt", `GD1 khong cao duoc keo mo cua cho ${miss.length} tran:\n${miss.map((m) => "- " + m).join("\n")}${why}\n\nViec can lam: xem bongdainfo da co keo chua, sua loi neu co, roi chay tay workflow chay-gd1.`);
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "odds_alert=true\n");
}
// "khong phu C2/C3" chi la ghi chu (nguon theo mua khong co giai do, nguon theo ngay bu), khong phai loi.
const errors = report.providerFailures.filter((x) => !x.includes(": khong phu "));
if (report.baselines === 0 && errors.length > 0) {
  console.error("Khong ghi duoc tran nao va co loi nguon du lieu.");
  process.exit(1);
}
if (report.baselines === 0) console.log("Khong con tran nao chua da trong ngay UTC dang quet: khong phai loi.");
