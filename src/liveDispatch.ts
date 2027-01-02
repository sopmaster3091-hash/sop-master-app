// Cloudflare Worker (Cron Trigger chinh xac tung phut) goi GitHub Actions chay GD2/GD3, thay cho cron GitHub hay tre/bi bo.
// Chi goi khi co tran trong lich GD1 (baseline_scans) dang o cua so quet GD2/GD3 va chua quet xong.
import type { Repo } from "./repo.ts";
import { pickStage, RETRY_AFTER_MIN } from "./pipeline/tracking.ts";
import { retryG3Min, stagesG3 } from "./pipeline/lockin.ts";

export interface DueLive { match_id: string; stage: "G2A" | "G2B" | "G3A" | "G3B" | "G3C" }

export async function dueLiveStages(repo: Pick<Repo, "baselinesSince" | "scanStatus">, now: Date): Promise<DueLive[]> {
  const iso = (m: number) => new Date(now.getTime() + m * 60000).toISOString().replace("Z", "+00:00");
  const rows = await repo.baselinesSince(iso(5), iso(180));   // G3C ket thuc khi con 5 phut; G2A mo khi con 180 phut
  if (rows.length === 0) return [];
  const status = await repo.scanStatus(rows.map((r) => r.match_id), ["G2A", "G2B", "G3A", "G3B", "G3C"]);
  const done = (id: string, st: string, retryMin: number) => status.some((r) => r.match_id === id && r.stage === st &&
    (r.ok === true || (r.done_at !== null && now.getTime() - new Date(r.done_at).getTime() < retryMin * 60000)));
  const out: DueLive[] = [];
  for (const b of rows) {
    const m = (new Date(b.kickoff_time_gmt7).getTime() - now.getTime()) / 60000;
    const g2 = pickStage(m); if (g2 && !done(b.match_id, g2, RETRY_AFTER_MIN)) out.push({ match_id: b.match_id, stage: g2 });
    const g3 = stagesG3(m).find((st) => !done(b.match_id, st, retryG3Min(st))); if (g3) out.push({ match_id: b.match_id, stage: g3 });
  }
  return out;
}

export interface DispatchEnv { GH_DISPATCH_TOKEN?: string; GH_REPO?: string; GH_WORKFLOW?: string; GH_REF?: string }

/** POST workflow_dispatch (task = chay-gd2-gd3). GitHub tra 204 khi nhan lenh. */
export async function dispatchLive(env: DispatchEnv, fetchImpl: typeof fetch = fetch.bind(globalThis), task = "chay-gd2-gd3"): Promise<{ ok: boolean; status: number; note: string }> {
  if (!env.GH_DISPATCH_TOKEN || !env.GH_REPO) return { ok: false, status: 0, note: "thieu GH_DISPATCH_TOKEN hoac GH_REPO" };
  const url = `https://api.github.com/repos/${env.GH_REPO}/actions/workflows/${env.GH_WORKFLOW || "van-hanh.yml"}/dispatches`;
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "sop-master-worker", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: env.GH_REF || "main", inputs: { task } }),
  });
  return { ok: res.status === 204, status: res.status, note: res.status === 204 ? "da goi GitHub" : (await res.text()).slice(0, 200) };
}
