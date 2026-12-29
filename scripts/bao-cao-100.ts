// Du 100 tran moi thi ghi bao-cao-100.txt va dat output send=true. --da-gui: danh dau sau khi mail da gui.
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY.
import { appendFileSync, writeFileSync } from "node:fs";
import { report100, type Audit100, type Outcome } from "../src/report100.ts";
import { supabaseAuthHeaders } from "../src/keys.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
const base = `${e.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`, auth = supabaseAuthHeaders(e.SUPABASE_SERVICE_KEY);
const call = async (path: string, init: RequestInit = {}) => {
  const r = await fetch(`${base}/${path}`, { ...init, headers: { ...auth, "content-type": "application/json", ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(`${path.split("?")[0]}: ${r.status} ${await r.text()}`);
  return r;
};
const flag = ((await (await call("system_flags?flag=eq.REPORT_100&select=details")).json()) as { details?: { sent?: number } }[])[0];
const sent = Number(flag?.details?.sent ?? 0);
async function readAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let o = 0; ; o += 1000) {
    const page = (await (await call(`${path}&limit=1000&offset=${o}`)).json()) as T[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
const rows = await readAll<Audit100>("closed_loop_audits?select=match_id,audit_payload&ft_score_actual=not.is.null&order=match_id");
const outcomes = await readAll<Outcome>("prediction_outcomes?select=market,model_prob,market_prob,result&order=match_id,market,selection");
const out = report100(rows, sent, outcomes);
if (process.argv.includes("--da-gui")) {
  if (out) await call("system_flags?on_conflict=flag", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ flag: "REPORT_100", active: false, details: { sent: out.block } }]) });
} else if (out) {
  writeFileSync("bao-cao-100.txt", out.text + "\n");
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "send=true\n");
  console.log(out.text);
} else console.log(`Bao cao 100 tran: co ${rows.length} tran, chua du khoi moi.`);
