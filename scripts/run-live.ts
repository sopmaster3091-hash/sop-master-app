// Chạy GĐ2 (quét kèo) rồi GĐ3 (đội hình, Tầng, xiên) ngoài Worker, mỗi 15 phút trên GitHub Actions.
// Mỗi giai đoạn tự biết trận nào đến hạn nên lượt chạy không có trận nào đến hạn gần như không tốn lượt API.
// Biến môi trường: SUPABASE_URL, SUPABASE_SERVICE_KEY, API_FOOTBALL_KEY (bắt buộc), SEASON, API_FOOTBALL_DAILY_LIMIT.
import { SupabaseRepo } from "../src/repo.ts";
import { ApiFootball } from "../src/providers/apiFootball.ts";
import { runTracking } from "../src/pipeline/tracking.ts";
import { runLockin } from "../src/pipeline/lockin.ts";
import { seasonStartYearUtc } from "../src/time.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
if (!e.API_FOOTBALL_KEY) throw new Error("thieu API_FOOTBALL_KEY (keo va doi hinh chi lay duoc tu API-Football)");
const now = new Date();
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const season = e.SEASON || seasonStartYearUtc(now);
const dailyLimit = Number(e.API_FOOTBALL_DAILY_LIMIT) || 100;

// Hai lần tạo ApiFootball riêng để mỗi giai đoạn ghi đúng số lượt đã dùng của chính nó.
const g2 = await runTracking({ repo, odds: new ApiFootball(e.API_FOOTBALL_KEY), now, season, dailyLimit });
console.log("GD2", JSON.stringify(g2, null, 2));
const g3 = await runLockin({ repo, odds: new ApiFootball(e.API_FOOTBALL_KEY), now, season, dailyLimit });
console.log("GD3", JSON.stringify(g3, null, 2));
const stopped = [g2.stoppedEarly, g3.stoppedEarly].filter(Boolean);
if (stopped.length && g2.tracked + g3.written === 0) { console.error("Dung som: " + stopped.join(" | ")); process.exit(1); }
