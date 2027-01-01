// Chay GD1 ngoai Worker (GitHub Actions hoac may cua ban): cung ma voi Worker, khong bi gioi han 10 ms CPU.
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY, FOOTBALL_DATA_TOKEN, LEAGUES, SEASON.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { EloTable } from "../src/pipeline/elo.ts";
import { SupabaseRepo } from "../src/repo.ts";
import { buildProviders } from "../src/pipeline/providers.ts";
import { parseCupIds, runBaseline } from "../src/pipeline/baseline.ts";
import { scanWindowUtc, seasonStartYearUtc } from "../src/time.ts";
import { fillCornersApi, loadSideHave } from "../src/pipeline/sideRefill.ts";
import { bongdaFeed, dailyLimitOf, h2hSource, h2hSupplement, liveSource } from "../src/pipeline/sources.ts";
import { DEFAULT_LEAGUES } from "../src/leagues.ts";
import { syncRounds } from "../src/pipeline/rounds.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { loadCardRisk } from "../src/pipeline/cardRisk.ts";
import { applyDcRho } from "../src/pipeline/rho.ts";
import { runSideMarkets, SupabaseSideDb } from "../src/pipeline/sideMarkets.ts";
import { runMoneyway } from "../src/pipeline/moneyFlow.ts";
import { makeRefereeOf } from "../src/pipeline/refereeOf.ts";
import type { LeagueCode } from "../src/providers/types.ts";
import { CardOddsApi, supabaseListCache } from "../extra/cardOddsApi.ts";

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
// Keo the (Total Cards) qua API: can ODDS_API_KEY hoac ODDSPAPI_KEY. Khong co khoa thi bo qua.
const cardApi = e.ODDS_API_KEY || e.ODDSPAPI_KEY ? new CardOddsApi(e.ODDS_API_KEY ?? "", e.ODDSPAPI_KEY ?? "", undefined, undefined, (e.ODDSPAPI_BOOKMAKERS || "pinnacle").split(",").map((x) => x.trim()).filter(Boolean)) : null;
if (cardApi) cardApi.cache = supabaseListCache(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const report = await runBaseline({ cardPrepare: cardApi ? (l) => cardApi.prepare(l) : undefined, cardOdds: cardApi ? (m) => cardApi.forMatch(m) : undefined, repo, providers, now, leagues, season: e.SEASON || seasonStartYearUtc(now), odds, h2h, h2hExtra, elo, extraSchedule, cardRiskFactory: (resolve) => loadCardRisk({ history: cardHistory, leagues, season: e.SEASON || seasonStartYearUtc(now), now, resolve, refereeOf: makeRefereeOf(h2hExtra, e.SEASON || seasonStartYearUtc(now), resolve) ?? undefined, log: console.log }), bongdaCupIds: parseCupIds(e.BONGDAINFO_CUP_IDS), dailyLimit: dailyLimitOf(e, 5000) });
console.log(JSON.stringify(report, null, 2));
// Moc dong tien GD1 (moneyway). Loi o day KHONG duoc lam hong GD1.
try { console.log(`Moneyway: da luu ${await runMoneyway({ repo, url: e.SUPABASE_URL, key: e.SUPABASE_SERVICE_KEY, now })} tran`); }
catch (x) { console.log("Moneyway: bo qua (" + (x instanceof Error ? x.message : x) + ")"); }
if (cardApi) console.log(`Keo the: OddsPapi dung ${cardApi.opRequests} request; The Odds API con ${cardApi.credits ?? "? (khong goi)"} credit`);
// GD1 goc: kqbd.mobi -> match_side_markets (nut Phat goc). Loi o day KHONG duoc lam hong GD1.
// So vong dau cho CT6 (chi tai khi bang fixture_rounds con trong).
try { if (e.FOOTBALL_DATA_TOKEN) console.log("Vong dau", JSON.stringify(await syncRounds(repo, new FootballData(e.FOOTBALL_DATA_TOKEN), String(e.SEASON || seasonStartYearUtc(now))))); } catch (err) { console.log("Vong dau loi", String(err)); }
try { console.log("Goc", JSON.stringify(await runSideMarkets({ repo, db: new SupabaseSideDb(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), now }), null, 2)); }
catch (x) { console.log("Goc: bo qua (" + (x instanceof Error ? x.message : x) + ")"); }
// kqbd.mobi chua co goc -> lay tu cung phan hoi OddsPapi da tai cho keo the.
if (cardApi) {
  try {
    const win = scanWindowUtc(now);
    const list = await repo.baselinesSince(now.toISOString().replace("Z", "+00:00"), new Date(win.toMs).toISOString().replace("Z", "+00:00"));
    const have = await loadSideHave(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY, list.map((b) => b.match_id));
    console.log(`Goc tu OddsPapi: ghi ${await fillCornersApi({ repo, db: new SupabaseSideDb(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), now, toMs: win.toMs, have, fetchCorners: (m) => cardApi.cornersFor(m) })} tran`);
  } catch (x) { console.log("Goc tu OddsPapi: bo qua (" + (x instanceof Error ? x.message : x) + ")"); }
}
// Thieu keo mo cua: ghi file thu bao, workflow se gui mail cho ban (G1 chi cao 1 lan, ban tu sua va cao thu cong).
const miss = report.openingOdds?.missingMatches ?? [];
if (miss.length) {
  const why = report.openingOdds?.stoppedEarly ? `\nDung som: ${report.openingOdds.stoppedEarly}` : "";
  const detail = report.openingOdds?.reasons?.length ? `\n\nLy do:\n${report.openingOdds.reasons.map((r) => "- " + r).join("\n")}` : "";
  writeFileSync("odds-alert.txt", `GD1 khong cao duoc keo mo cua cho ${miss.length} tran:\n${miss.map((m) => "- " + m).join("\n")}${why}${detail}\n\nViec can lam: xem bongdainfo da co keo chua, sua loi neu co, roi chay tay workflow chay-gd1.`);
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "odds_alert=true\n");
}
// "khong phu C2/C3" chi la ghi chu (nguon theo mua khong co giai do, nguon theo ngay bu), khong phai loi.
const errors = report.providerFailures.filter((x) => !x.includes(": khong phu "));
if (report.baselines === 0 && errors.length > 0) {
  console.error("Khong ghi duoc tran nao va co loi nguon du lieu.");
  process.exit(1);
}
if (report.baselines === 0) console.log("Khong con tran nao chua da trong ngay UTC dang quet: khong phai loi.");
