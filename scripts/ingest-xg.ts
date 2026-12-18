// Ghi xG vao team_xg_history (CT1-xG, CT5 SP_Edge doc tu bang nay).
// Che do 1 (lay tu FotMob): node --experimental-strip-types --no-warnings scripts/ingest-xg.ts [data/xg-matches.json]
//   File la mang [{ "matchId": 4506123, "date": "2026-12-12", "home": "Liverpool", "away": "Leeds United" }, ...]. Ten doi phai ghep duoc voi CLB (team_aliases).
// Che do 2 (co san dong): ... scripts/ingest-xg.ts --rows duong/dan/rows.json   (mang {team,match_date,opponent,xg,xga,sp_xg,sp_xga})
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY. FotMob co the chan (WAF): bi chan lien tiep thi dung, phan da lay van duoc ghi.
import { readFileSync } from "node:fs";
import { SupabaseRepo } from "../src/repo.ts";
import { ingestXg, validRows } from "../src/pipeline/xgIngest.ts";
import type { XgMatchRef } from "../src/pipeline/xgIngest.ts";
import { fetchSingleMatchDetails } from "./step1-fetch-raw-xg-fotmob.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const args = process.argv.slice(2);
const rowsFile = args[args.indexOf("--rows") + 1];

if (args.includes("--rows")) {
  const { ok, bad } = validRows(JSON.parse(readFileSync(rowsFile, "utf8")));
  await repo.upsertXgHistory(ok as unknown as Record<string, unknown>[]);
  console.log(JSON.stringify({ rowsWritten: ok.length, rowsRejected: bad }, null, 2));
} else {
  const file = args[0] ?? new URL("../data/xg-matches.json", import.meta.url).pathname;
  const matches = JSON.parse(readFileSync(file, "utf8")) as XgMatchRef[];
  const rep = await ingestXg(repo, matches, (id, ref) => fetchSingleMatchDetails(id, ref.pageUrl));
  console.log(JSON.stringify(rep, null, 2));
  if (rep.rowsWritten === 0 && rep.requested > 0) { console.error("Khong ghi duoc dong nao (xem skipped/stoppedEarly)."); process.exit(1); }
}
