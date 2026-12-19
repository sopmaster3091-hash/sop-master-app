// Chạy GĐ2 (quét kèo) rồi GĐ3 (đội hình, Tầng, xiên) ngoài Worker, mỗi 15 phút trên GitHub Actions.
// Mỗi giai đoạn tự biết trận nào đến hạn nên lượt chạy không có trận nào đến hạn gần như không tốn lượt API.
// Biến môi trường: SUPABASE_URL, SUPABASE_SERVICE_KEY, SPORTAPI_KEY, SEASON.
import { SupabaseRepo } from "../src/repo.ts";
import { dailyLimitOf, liveSource } from "../src/pipeline/sources.ts";
import { runTracking } from "../src/pipeline/tracking.ts";
import { runLockin } from "../src/pipeline/lockin.ts";
import { loadExtraInputs, runFullMovement, runSideMarkets, SupabaseSideDb } from "../src/pipeline/sideMarkets.ts";
import { applyDcRho } from "../src/pipeline/rho.ts";
import { seasonStartYearUtc } from "../src/time.ts";

const e = process.env;
console.log(`Dixon-Coles rho = ${applyDcRho(e)} (bien DC_RHO de doi; backtest: scripts/backtest-rho.ts)`);
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
console.log("Nguon du lieu GD2/GD3: LiveScore (doi hinh) + ESPN/BongdaInfo (keo)");
const now = new Date();
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const season = e.SEASON || seasonStartYearUtc(now);
const dailyLimit = dailyLimitOf(e, 5000);

// Hai lần tạo nguồn riêng để mỗi giai đoạn ghi đúng số lượt đã dùng của chính nó.
const g2 = await runTracking({ repo, odds: liveSource(e)!, now, season, dailyLimit });
console.log("GD2", JSON.stringify(g2, null, 2));
// Keo goc (kqbd.mobi) -> extra_odds_snapshots + match_side_markets. Loi o day KHONG duoc lam hong GD3.
try { console.log("Goc", JSON.stringify(await runSideMarkets({ repo, db: new SupabaseSideDb(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), now }), null, 2)); }
catch (x) { console.log("Goc: bo qua (" + (x instanceof Error ? x.message : x) + ")"); }
const sideDb = new SupabaseSideDb(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
// Bien dong keo toan tran (T3H -> moc moi nhat). Loi o day KHONG duoc lam hong GD3.
try { console.log("Bien dong", JSON.stringify(await runFullMovement({ repo, db: sideDb, now }), null, 2)); }
catch (x) { console.log("Bien dong: bo qua (" + (x instanceof Error ? x.message : x) + ")"); }
const g3 = await runLockin({ repo, odds: liveSource(e)!, now, season, dailyLimit, extra: (b, cl) => loadExtraInputs(sideDb, b, cl) });
console.log("GD3", JSON.stringify(g3, null, 2));
try { console.log("Bien dong (sau GD3)", JSON.stringify(await runFullMovement({ repo, db: sideDb, now }), null, 2)); } catch { /* bo qua */ }
const stopped = [g2.stoppedEarly, g3.stoppedEarly].filter(Boolean);
if (stopped.length && g2.tracked + g3.written === 0) { console.error("Dung som: " + stopped.join(" | ")); process.exit(1); }
