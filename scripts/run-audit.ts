// Chạy GĐ4b (hoàn tất sổ kiểm toán: xG thật, phút thi đấu, tất toán xiên, nguyên nhân thua) mỗi sáng trên GitHub Actions.
// Biến môi trường: SUPABASE_URL, SUPABASE_SERVICE_KEY, DATA_SOURCE ("free" = SportAPI + xG LiveScore, cần SPORTAPI_KEY; mặc định "apifootball" cần API_FOOTBALL_KEY), SEASON, API_FOOTBALL_DAILY_LIMIT.
import { SupabaseRepo } from "../src/repo.ts";
import { auditSource, dailyLimitOf, isFree } from "../src/pipeline/sources.ts";
import { runAudit4b } from "../src/pipeline/audit4b.ts";
import { seasonStartYearUtc } from "../src/time.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const source = auditSource(e);
if (!source) throw new Error(isFree(e) ? "thieu SPORTAPI_KEY (GD4b dung SportAPI khi DATA_SOURCE=free)" : "thieu API_FOOTBALL_KEY");
console.log("Nguon du lieu GD4b:", isFree(e) ? "free (SportAPI + xG LiveScore)" : "apifootball");
const now = new Date();
const report = await runAudit4b({ repo: new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), odds: source, now, season: e.SEASON || seasonStartYearUtc(now), dailyLimit: dailyLimitOf(e, 1000) });
console.log(JSON.stringify(report, null, 2));
if (report.stoppedEarly && report.finalized + report.incomplete === 0) { console.error("Dung som: " + report.stoppedEarly); process.exit(1); }
