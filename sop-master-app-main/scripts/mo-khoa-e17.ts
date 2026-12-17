// Mo khoa E-17 (vach do hieu chinh) bang tay. Sau khi mo, GD3 phat tin hieu tro lai va chuoi L-02 dem lai tu dau.
// Chay qua GitHub: Run workflow -> mo-khoa-e17. Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY, GITHUB_ACTOR (tu co).
import { E17_LOCK, SupabaseRepo } from "../src/repo.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const cur = await repo.getFlag(E17_LOCK);
if (!cur?.active) { console.log("E-17 dang khong bi khoa, khong can mo."); process.exit(0); }
console.log(`Dang khoa tu ${cur.set_at}: ${cur.reason ?? ""}`);
await repo.setFlag(E17_LOCK, false, { by: e.GITHUB_ACTOR ?? "tay" }, new Date());
await repo.recordError("E-17", null, "UNLOCK", { cleared_by: e.GITHUB_ACTOR ?? "tay", was_set_at: cur.set_at });
console.log("Da mo khoa E-17. GD3 se phat tin hieu o lan chay toi (moi 15 phut).");
