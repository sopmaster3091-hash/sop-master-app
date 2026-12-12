// Chạy GĐ4b (hoàn tất sổ kiểm toán: xG thật, phút thi đấu, tất toán xiên, nguyên nhân thua) mỗi sáng trên GitHub Actions.
// Biến môi trường: SUPABASE_URL, SUPABASE_SERVICE_KEY, API_FOOTBALL_KEY (bắt buộc), SEASON, API_FOOTBALL_DAILY_LIMIT.
import { SupabaseRepo } from "../src/repo.ts";
import { ApiFootball } from "../src/providers/apiFootball.ts";
import { runAudit4b } from "../src/pipeline/audit4b.ts";
import { seasonStartYearUtc } from "../src/time.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
if (!e.API_FOOTBALL_KEY) throw new Error("thieu API_FOOTBALL_KEY (xG that va thong ke tran chi lay duoc tu API-Football)");
const now = new Date();
const report = await runAudit4b({ repo: new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), odds: new ApiFootball(e.API_FOOTBALL_KEY), now, season: e.SEASON || seasonStartYearUtc(now), dailyLimit: Number(e.API_FOOTBALL_DAILY_LIMIT) || 100 });
console.log(JSON.stringify(report, null, 2));
if (report.stoppedEarly && report.finalized + report.incomplete === 0) { console.error("Dung som: " + report.stoppedEarly); process.exit(1); }
