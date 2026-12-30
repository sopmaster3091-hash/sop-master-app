// Bo dem 100 tran da kiem toan va duyet he so qua mail. Bang coef_runs: id = so khoi 100 tran.
import { supabaseAuthHeaders } from "./keys.ts";

export const BLOCK = 100;
export interface CoefRun { id: number; status: "cho_duyet" | "da_duyet" | "tu_choi" | "bo_qua" | "khong_doi"; token: string | null; report: string | null }
/** null = chua du khoi 100 tran moi. */
export const dueBlock = (audited: number, lastBlock: number): number | null => (Math.floor(audited / BLOCK) > lastBlock ? Math.floor(audited / BLOCK) : null);

export function coefStore(url: string, key: string, fetchImpl: typeof fetch = fetch.bind(globalThis)) {
  const call = async (path: string, init: RequestInit = {}) => {
    const r = await fetchImpl(`${url.replace(/\/$/, "")}/rest/v1/${path}`, { ...init, headers: { ...supabaseAuthHeaders(key), "content-type": "application/json", ...(init.headers ?? {}) } });
    if (!r.ok) throw new Error(`${path.split("?")[0]}: ${r.status} ${await r.text()}`);
    return r;
  };
  const write = async (path: string, method: string, body: unknown) => (await (await call(path, { method, headers: { prefer: "return=representation" }, body: JSON.stringify(body) })).json()) as CoefRun[];
  return {
    async audited(): Promise<number> {
      const r = await call("closed_loop_audits?select=match_id&ft_score_actual=not.is.null&limit=1", { headers: { prefer: "count=exact" } });
      const n = Number(r.headers.get("content-range")?.split("/")[1]);
      if (!Number.isFinite(n)) throw new Error("khong dem duoc so tran kiem toan");
      return n;
    },
    async last(): Promise<CoefRun | null> { return ((await (await call("coef_runs?select=id,status,token,report&order=id.desc&limit=1")).json()) as CoefRun[])[0] ?? null; },
    async add(row: Record<string, unknown>) {
      await write("coef_runs?status=eq.cho_duyet", "PATCH", { status: "bo_qua" });   // de xuat cu het hieu luc
      await write("coef_runs", "POST", [row]);
    },
    /** Chi de xuat dang cho va dung ma moi duoc doi; tra ve false neu khong co dong nao khop. */
    async decide(id: number, token: string, ok: boolean, now: Date): Promise<boolean> {
      const q = new URLSearchParams({ id: `eq.${id}`, token: `eq.${token}`, status: "eq.cho_duyet" });
      return (await write(`coef_runs?${q}`, "PATCH", { status: ok ? "da_duyet" : "tu_choi", applied: ok, decided_at: now.toISOString() })).length === 1;
    },
  };
}
