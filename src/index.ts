import { handleApi } from "./matchesApi.ts";
import type { Env as ApiEnv } from "./matchesApi.ts";
import { handleDuyet } from "./duyet.ts";
import { notesFor, runAiJob, summarize } from "./ai/notes.ts";
import type { AiBinding } from "./ai/notes.ts";
import { SupabaseRepo } from "./repo.ts";
import { buildProviders } from "./pipeline/providers.ts";
import { runBaseline } from "./pipeline/baseline.ts";
import { runResults } from "./pipeline/results.ts";
import { runStats4a } from "./pipeline/stats4a.ts";
import { AuditSources } from "./providers/auditSources.ts";
import { LiveScore } from "./providers/liveScore.ts";
import { SportApi } from "./providers/sportApi.ts";
import { dailyLimitOf } from "./pipeline/sources.ts";
import { applyDcRho } from "./pipeline/rho.ts";
import { dispatchLive, dueLiveStages } from "./liveDispatch.ts";
import type { DispatchEnv } from "./liveDispatch.ts";
import { dueJobs } from "./scheduler.ts";
import type { Job } from "./scheduler.ts";
import { seasonStartYearUtc } from "./time.ts";
import { DEFAULT_LEAGUES } from "./leagues.ts";
import type { LeagueCode } from "./providers/types.ts";

export interface Env extends ApiEnv, DispatchEnv {
  SUPABASE_SERVICE_KEY?: string;     // SECRET. Chi dung o Worker.
  FOOTBALL_DATA_TOKEN?: string;      // SECRET
  DC_RHO?: string;                   // Dixon-Coles rho (-0.3..0.1); de trong = mac dinh cua engine
  AI?: AiBinding;                    // Workers AI ([ai] trong wrangler.toml)
  SPORTAPI_KEY?: string;             // SECRET. Du phong ty so + chi tiet tran (phut thi dau, the, goc) cho GD4a
  SOURCE_DAILY_LIMIT?: string;       // han muc luot goi/ngay cua nguon chi tiet tran (mac dinh 1000)
  BASELINE_IN_WORKER?: string;       // "1" de GD1 chay trong Worker (can goi tra phi hoac chay thu). Mac dinh: GD1 chay o GitHub Actions
  LEAGUES?: string;                  // vd "EPL,LALIGA,SERIE_A,BUNDESLIGA,LIGUE_1,C1,C2,C3" (mac dinh 8 giai)
  SEASON?: string;                   // vd "2026"; de trong thi tu tinh
}


export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/api/duyet") return handleDuyet(req, env);
    if (url.pathname === "/api/ai") return Response.json({ notes: await notesFor(env, url.searchParams.get("id") ?? "").catch(() => []) });
    if (url.pathname === "/api/tom-tat") {
      const text = await summarize(env, url.searchParams.get("id") ?? "", url.searchParams.get("t") ?? "").catch(() => null);
      return new Response(text ?? "", { status: text ? 200 : 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    if (url.pathname.startsWith("/api/")) return handleApi(req, env);
    return env.ASSETS.fetch(req);
  },

  async scheduled(event: { cron: string }, env: Env): Promise<void> {
    const now = new Date();
    applyDcRho({ DC_RHO: env.DC_RHO });
    // AI: moi 5 phut mot viec, tranh khung GD1. Loi AI khong anh huong cac viec khac.
    if (now.getUTCMinutes() % 5 === 4 && !(now.getUTCHours() === 23 && now.getUTCMinutes() < 10)) {
      try { const done = await runAiJob(env, now); if (done) console.log(`ai ${done}`); } catch (e) { console.log(`loi ai: ${String(e)}`); }
    }
    const leagues = (env.LEAGUES || DEFAULT_LEAGUES).split(",").map((x) => x.trim()).filter(Boolean) as LeagueCode[];
    const jobs: Job[] = dueJobs(event.cron, now, leagues.length).filter((j) => j.kind !== "baseline" || env.BASELINE_IN_WORKER === "1");
    if (jobs.length === 0) return;
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) { console.log("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY"); return; }
    const repo = new SupabaseRepo(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
    if (jobs.some((j) => j.kind === "dispatch")) {
      try {
        const due = await dueLiveStages(repo, now);
        if (due.length > 0) console.log(JSON.stringify({ job: "dispatch", due: due.length, ...(await dispatchLive(env)) }));
      } catch (e) { console.log(`loi dispatch: ${String(e)}`); }
    }
    const rest = jobs.filter((j): j is Exclude<Job, { kind: "dispatch" }> => j.kind !== "dispatch");
    if (rest.length === 0) return;
    const providers = buildProviders(env);
    if (providers.length === 0) { console.log("chua co khoa nguon du lieu nao"); return; }
    const season = env.SEASON || seasonStartYearUtc(now);
    for (const job of rest) {
      try {
        // Mot nguon chi tiet dung chung cho ghi phut (runResults) va the/goc (runStats4a): cung mot tran chi ton luot mot lan.
        const details = env.SPORTAPI_KEY ? new AuditSources(new SportApi(env.SPORTAPI_KEY), new LiveScore()) : undefined;
        const rep = job.kind === "baseline"
          ? await runBaseline({ repo, providers, now, leagues: [leagues[job.leagueIndex]], season })
          : await runResults({ repo, providers, now, season, details, dailyLimit: dailyLimitOf(env, 1000), daySources: [new LiveScore(), ...(env.SPORTAPI_KEY ? [new SportApi(env.SPORTAPI_KEY)] : [])] });
        if (job.kind === "results" && details && !(rep as { minutes?: { stoppedEarly: string | null } }).minutes?.stoppedEarly) {   // het subrequest/han muc o buoc phut thi de the/goc lan sau
          // Loi the/goc khong duoc che mat bao cao ty so/phut vua chay xong.
          try { console.log("stats4a", JSON.stringify(await runStats4a({ repo, source: details, now, season }))); }
          catch (e) { console.log(`loi stats4a: ${String(e)}`); try { await repo.recordError("E-13", null, "G4A", { message: `stats4a: ${String(e)}` }); } catch { /* bo qua */ } }
        }
        console.log(JSON.stringify({ job: job.kind, ...rep }));
      } catch (e) {
        console.log(`loi ${job.kind}: ${String(e)}`);
        try { await repo.recordError("E-13", null, job.kind, { message: String(e) }); } catch { /* bo qua */ }
      }
    }
  },
};
