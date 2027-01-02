// Hom qua (co xG, phut, chan thuong moi) hoac hom nay co tran cua 166 CLB o BAT KY giai nao (ca cup, sieu cup) khong?
// Ghi run=true/false cho job nap-xg. Doc lich loi hoac rong thi van chay (run=true).
import { appendFileSync } from "node:fs";
import { SupabaseRepo } from "../src/repo.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { pagePropsOf } from "../src/providers/fotmobReferee.ts";
import { MINUTE_COMPS } from "../src/pipeline/minuteComps.ts";
import { scanWindowUtc } from "../src/time.ts";

const e = process.env;
let run = false;
try {
  const repo = new SupabaseRepo(e.SUPABASE_URL!, e.SUPABASE_SERVICE_KEY!);
  const matcher = new ClubMatcher(await repo.loadClubs(), await repo.loadAliases());
  const day = scanWindowUtc(new Date()).fromMs, from = day - 86400000, to = day + 86400000;
  for (const [comp, id] of Object.entries(MINUTE_COMPS)) {
    const r = await fetch(`https://www.fotmob.com/leagues/${id}/overview/league`, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    const props: any = r.ok ? pagePropsOf(await r.text()) : null;
    const list = props?.fixtures?.allMatches ?? props?.matches?.allMatches;
    if (!list) throw new Error(`${comp}: khong doc duoc lich (HTTP ${r.status})`);
    const hit = list.find((m: any) => { const ko = Date.parse(m?.status?.utcTime); return !m?.status?.cancelled && ko >= from && ko < to &&
      (matcher.match(m.home.longName || m.home.name) || matcher.match(m.away.longName || m.away.name)); });
    if (hit) { run = true; console.log(`co tran ${comp}: ${hit.home.name} - ${hit.away.name}`); break; }
  }
  if (!run) console.log("hom qua va hom nay khong co tran cua 166 CLB, bo qua");
} catch (x) { run = true; console.log(`${x instanceof Error ? x.message : x}: van nap`); }
if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, `run=${run}\n`);
