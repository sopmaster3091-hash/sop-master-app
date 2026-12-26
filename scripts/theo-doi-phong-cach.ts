// Chup loi choi tung CLB dau moi thang vao club_style_snapshots (goc thuong/bi, hieu so ban thang; time-decay 10 tran).
// So voi anh thang truoc: chi so nao lech >= 2 do lech chuan (tinh tren muc thay doi cua ca giai) thi ghi vao flags. Chi de tham khao, khong doi mo hinh.
// Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY, DRY=1 (chi in, khong ghi).
import { styleSnapshots } from "../extra/clubStyle.ts";
import type { StyleRow } from "../extra/clubStyle.ts";
import { supabaseAuthHeaders } from "../src/keys.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const base = `${e.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`, auth = supabaseAuthHeaders(e.SUPABASE_SERVICE_KEY);

async function readAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${base}/${path}&limit=1000&offset=${offset}`, { headers: auth });
    if (!r.ok) throw new Error(`doc ${path}: ${r.status} ${await r.text()}`);
    const page = (await r.json()) as T[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

const clubs = await readAll<{ club_id: string; league_code: string }>("clubs?select=club_id,league_code&order=club_id");
const history = await readAll<StyleRow>("team_corner_history?select=team,match_date,corners_for,corners_against,goals_for,goals_against&order=team,match_date");
const rows = styleSnapshots(history, new Map(clubs.map((c) => [c.club_id, c.league_code])), new Date());
console.log(JSON.stringify({ matches: history.length, clubs: rows.length, flagged: rows.filter((r) => r.flags.length).map((r) => ({ club: r.club_id, flags: r.flags })) }, null, 1));
if (!rows.length) throw new Error("khong du du lieu de chup");
if (e.DRY !== "1") {
  const r = await fetch(`${base}/club_style_snapshots?on_conflict=club_id,snapshot_month`, { method: "POST", headers: { ...auth, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
  if (!r.ok) throw new Error(`ghi club_style_snapshots: ${r.status} ${await r.text()}`);
  console.log(`Da ghi ${rows.length} CLB`);
}
