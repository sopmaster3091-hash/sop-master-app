// Chay mot lan (chay lai khong loi). Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY. DRY=1: chi dem, khong ghi.
import { SupabaseRepo } from "../src/repo.ts";
import { supabaseAuthHeaders } from "../src/keys.ts";
import { mergeH2H, h2hKey, recentH2H, H2H_YEARS } from "../src/pipeline/h2h.ts";
import { CSV_CLUBS, CSV_DIVS, collectCsv, seasonCodes } from "../src/pipeline/h2hBackfill.ts";
import type { H2HItem } from "../src/providers/types.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
const base = `${e.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
const headers = { ...supabaseAuthHeaders(e.SUPABASE_SERVICE_KEY), "content-type": "application/json" };
async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(`${base}/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r;
}

const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const names = new Map((await repo.loadClubs()).map((c) => [c.club_id, c.club_name]));
const found = new Map<string, H2HItem[]>();
const year = new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1;
let files = 0; const failed: string[] = [];
for (const [league, divs] of Object.entries(CSV_DIVS))
  for (const div of divs)
    for (const s of seasonCodes(year - H2H_YEARS, year)) {
      const r = await fetch(`https://www.football-data.co.uk/mmz4281/${s}/${div}.csv`);
      if (!r.ok) { failed.push(`${s}/${div}: ${r.status}`); continue; }
      collectCsv(await r.text(), league, div, names, found); files++;
    }
const seen = new Set([...found.keys()].flatMap((k) => k.split("|")));
const noData = Object.values(CSV_CLUBS).flatMap((m) => Object.values(m)).filter((id) => !seen.has(id));
console.log(JSON.stringify({ files, pairs: found.size, failed, clubsWithoutData: noData }, null, 1));
if (found.size === 0) throw new Error("khong doc duoc tran nao");
if (e.DRY === "1") process.exit(0);

const old: { pair_key: string; items: H2HItem[] | null; source: string | null; updated_at: string }[] = [];
for (let off = 0; ; off += 1000) {
  const page = await (await api(`h2h_pairs?select=pair_key,items,source,updated_at&order=pair_key&limit=1000&offset=${off}`)).json();
  old.push(...page); if (page.length < 1000) break;
}
const oldBy = new Map(old.map((r) => [r.pair_key, r]));
const rows = [...new Set([...found.keys(), ...oldBy.keys()])].map((key) => {
  const items = found.get(key) ?? [];
  const o = oldBy.get(key);
  const source = o?.source ? (o.source.includes("csv") || !found.has(key) ? o.source : `${o.source}+csv`) : "csv";
  return { pair_key: key, items: recentH2H(mergeH2H(o?.items ?? [], items)), source, updated_at: o?.updated_at ?? new Date().toISOString() };
});
for (let i = 0; i < rows.length; i += 200)
  await api("h2h_pairs?on_conflict=pair_key", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows.slice(i, i + 200)) });

// Cap nhat ngay cac the tran sap da, khong phai cho GD1 ngay mai.
const all = new Map(rows.map((r) => [r.pair_key, r.items]));
const from = new Date(Date.now() - 86400_000).toISOString(), to = new Date(Date.now() + 7 * 86400_000).toISOString();
let patched = 0;
for (const b of await repo.baselinesSince(from, to)) {
  const items = all.get(h2hKey(b.match_id));
  if (!items) continue;
  await api(`baseline_scans?match_id=eq.${encodeURIComponent(b.match_id)}`, { method: "PATCH", headers: { prefer: "return=minimal" }, body: JSON.stringify({ h2h_history: items }) });
  patched++;
}
console.log(JSON.stringify({ written: rows.length, cardsUpdated: patched }));
