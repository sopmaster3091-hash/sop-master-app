// GD1 (goc): nap lich su goc tung doi (cot HC/AC) tu football-data.co.uk vao bang team_corner_history. Chay ngoai Worker (Actions: nap-goc).
// Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY, SEASON (tuy chon), DRY=1 (chi in, khong ghi).
import { SupabaseRepo } from "../src/repo.ts";
import { SupabaseSideDb } from "../src/pipeline/sideMarkets.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { FD_CSV_CODE, fdCsvUrl } from "../src/providers/footballDataCsv.ts";
import { cornerRowsFromMatch, parseFdCornerCsv } from "../extra/history.ts";
import { seasonStartYearUtc } from "../src/time.ts";
import type { LeagueCode } from "../src/providers/types.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY), db = new SupabaseSideDb(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const matcher = new ClubMatcher(await repo.loadClubs(), await repo.loadAliases());
const cur = Number(e.SEASON || seasonStartYearUtc(new Date()));
const rows = new Map<string, Record<string, unknown>>(); const failed: string[] = []; const unmatched = new Set<string>(); let files = 0;
for (const league of Object.keys(FD_CSV_CODE) as LeagueCode[]) for (const season of [String(cur - 1), String(cur)]) {
  const url = fdCsvUrl(league, season); if (!url) continue;
  const r = await fetch(url); if (!r.ok) { failed.push(`${league} ${season}: ${r.status}`); continue; } files++;
  const resolve = (n: string) => { const id = matcher.match(n, league); if (!id) unmatched.add(`${league}:${n}`); return id; };
  for (const m of parseFdCornerCsv(await r.text())) for (const row of cornerRowsFromMatch(m, resolve)) rows.set(`${row.team}|${row.match_date}`, row as unknown as Record<string, unknown>);
}
console.log(JSON.stringify({ files, rows: rows.size, failed, unmatched: [...unmatched].slice(0, 30) }, null, 1));
if (rows.size === 0) throw new Error("khong doc duoc dong goc nao");
if (e.DRY === "1") process.exit(0);
const all = [...rows.values()]; for (let i = 0; i < all.length; i += 500) await db.upsertCornerHistory!(all.slice(i, i + 500));
console.log(`Da ghi ${all.length} dong vao team_corner_history`);
