import { handleApi } from "./matchesApi.ts";
import type { Env as ApiEnv } from "./matchesApi.ts";
import { SupabaseRepo } from "./repo.ts";
import { buildProviders } from "./pipeline/providers.ts";
import { runBaseline } from "./pipeline/baseline.ts";
import { runResults } from "./pipeline/results.ts";
import { dueJobs } from "./scheduler.ts";
import type { Job } from "./scheduler.ts";
import { seasonStartYearUtc } from "./time.ts";
import { DEFAULT_LEAGUES } from "./leagues.ts";
import type { LeagueCode } from "./providers/types.ts";

export interface Env extends ApiEnv {
  SUPABASE_SERVICE_KEY?: string;     // SECRET. Chi dung o Worker.
  FOOTBALL_DATA_TOKEN?: string;      // SECRET
  API_FOOTBALL_KEY?: string;         // SECRET
  BASELINE_IN_WORKER?: string;       // "1" de GD1 chay trong Worker (can goi tra phi hoac chay thu). Mac dinh: GD1 chay o GitHub Actions
  LEAGUES?: string;                  // vd "EPL,LALIGA,SERIE_A,BUNDESLIGA,LIGUE_1,C1,C2,C3" (mac dinh 8 giai)
  SEASON?: string;                   // vd "2026"; de trong thi tu tinh
}


export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return handleApi(req, env);
    return env.ASSETS.fetch(req);
  },

  async scheduled(event: { cron: string }, env: Env): Promise<void> {
    const now = new Date();
    const leagues = (env.LEAGUES || DEFAULT_LEAGUES).split(",").map((x) => x.trim()).filter(Boolean) as LeagueCode[];
    const jobs: Job[] = dueJobs(event.cron, now, leagues.length).filter((j) => j.kind !== "baseline" || env.BASELINE_IN_WORKER === "1");
    if (jobs.length === 0) return;
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) { console.log("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY"); return; }
    const repo = new SupabaseRepo(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
    const providers = buildProviders(env);
    if (providers.length === 0) { console.log("chua co khoa nguon du lieu nao"); return; }
    const season = env.SEASON || seasonStartYearUtc(now);
    for (const job of jobs) {
      try {
        const rep = job.kind === "baseline"
          ? await runBaseline({ repo, providers, now, leagues: [leagues[job.leagueIndex]], season })
          : await runResults({ repo, providers, now, season });
        console.log(JSON.stringify({ job: job.kind, ...rep }));
      } catch (e) {
        console.log(`loi ${job.kind}: ${String(e)}`);
        try { await repo.recordError("E-13", null, job.kind, { message: String(e) }); } catch { /* bo qua */ }
      }
    }
  },
};
