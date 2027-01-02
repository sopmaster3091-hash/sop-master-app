// Chạy GĐ4b (hoàn tất sổ kiểm toán: xG thật, phút thi đấu, tất toán xiên, nguyên nhân thua) mỗi sáng trên GitHub Actions.
// Biến môi trường: SUPABASE_URL, SUPABASE_SERVICE_KEY, SPORTAPI_KEY, SEASON.
import { SupabaseRepo } from "../src/repo.ts";
import { auditSource, dailyLimitOf } from "../src/pipeline/sources.ts";
import { runAudit4b } from "../src/pipeline/audit4b.ts";
import { runCupFinals } from "../src/pipeline/cupFinals.ts";
import { LiveScore } from "../src/providers/liveScore.ts";
import { SportApi } from "../src/providers/sportApi.ts";
import { seasonStartYearUtc } from "../src/time.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const source = auditSource(e);
if (!source) throw new Error("thieu SPORTAPI_KEY");
console.log("Nguon du lieu GD4b: SportAPI + xG LiveScore");
const now = new Date();
const report = await runAudit4b({ repo: new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), odds: source, now, season: e.SEASON || seasonStartYearUtc(now), dailyLimit: dailyLimitOf(e, 1000) });
console.log(JSON.stringify(report, null, 2));
// Ti so chung cuoc tran cup (hiep phu / luan luu) de biet doi di tiep. Loi o day khong lam hong kiem toan.
try {
  const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
  console.log("Cup", JSON.stringify(await runCupFinals({ repo, now, season: e.SEASON || seasonStartYearUtc(now), sources: [new LiveScore(), new SportApi(e.SPORTAPI_KEY!)] })));
} catch (x) { console.log(`Cup: bo qua (${x instanceof Error ? x.message : x})`); }
if (report.stoppedEarly && report.finalized + report.incomplete === 0) { console.error("Dung som: " + report.stoppedEarly); process.exit(1); }
