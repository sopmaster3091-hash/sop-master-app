// Backtest 100 tran (Brier, log-loss, ti le dung 1X2) tu xac suat GD1 da ghi truoc gio da. Chi doc database.
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY.
import { SupabaseRepo } from "../src/repo.ts";
import { runBacktest } from "../src/pipeline/backtest.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
console.log(JSON.stringify(await runBacktest(new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY)), null, 2));
