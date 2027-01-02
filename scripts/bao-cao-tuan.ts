// Lap bao cao lai/lo tuan, ghi ra bao-cao-tuan.txt de buoc sau gui mail. Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY.
import { writeFileSync } from "node:fs";
import { formatReport, summarize, weekWindow, type AuditRow, type TicketRow } from "../src/weeklyReport.ts";
import { learningText } from "../extra/learning.ts";

const e = process.env as Record<string, string | undefined>;
const base = (e.SUPABASE_URL ?? "").replace(/\/$/, ""), key = e.SUPABASE_SERVICE_KEY ?? "";
if (!base || !key) throw new Error("Thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
const rest = async <T>(path: string): Promise<T> => {
  const r = await fetch(`${base}/rest/v1/${path}`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
  if (!r.ok) throw new Error(`Supabase ${path.split("?")[0]} HTTP ${r.status}`);
  return (await r.json()) as T;
};
const COLS = "match_id,ft_score_actual,tier1_result_pnl,tier2_result_pnl,tier3_result_pnl,tier4_result_pnl,tier4_score_result_pnl,net_pnl_coin";

const w = weekWindow(new Date());
const games = await rest<{ match_id: string }[]>(`baseline_scans?select=match_id&kickoff_time_gmt7=gte.${encodeURIComponent(w.fromUtc)}&kickoff_time_gmt7=lt.${encodeURIComponent(w.toUtc)}&limit=1000`);
const ids = new Set(games.map((g) => g.match_id));
const all = await rest<(AuditRow & { match_id: string })[]>(`closed_loop_audits?select=${COLS}&ft_score_actual=not.is.null&limit=5000`);
const legs = await rest<{ ticket_id: string; match_id: string }[]>("parlay_legs?select=ticket_id,match_id&limit=5000");
const weekTickets = new Set(legs.filter((l) => ids.has(l.match_id)).map((l) => l.ticket_id));
const tickets = await rest<TicketRow[]>("parlay_tickets?select=ticket_id,tier,result_pnl&result_pnl=not.is.null&limit=5000");
const text = formatReport(summarize(all.filter((a) => ids.has(a.match_id)), tickets.filter((t) => weekTickets.has(t.ticket_id))), summarize(all), w.label);
// Kem ket qua tu hoc moi nhat.
const [learn] = await rest<Parameters<typeof learningText>[0][]>("learning_runs?select=run_date,formulas,markets,data&order=run_date.desc&limit=1").catch(() => []);
const full = learn ? `${text}\n\n${learningText(learn)}` : `${text}\n\nTu hoc: chua co ket qua.`;
console.log(full);
writeFileSync("bao-cao-tuan.txt", full + "\n");
