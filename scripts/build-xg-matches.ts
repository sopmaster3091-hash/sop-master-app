// Lap data/xg-matches.json: tran da da (FotMob, 8 giai) + ten CLB chuan trong DB. Roi chay ingest-xg.ts doc file nay.
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY; tuy chon SEASON (mac dinh theo ngay), XG_PER_TEAM (mac dinh 12).
// FotMob co the chan (WAF) hoac doi duong dan: log in HTTP status + khoa cap 1 cua JSON de chinh. Khong ghi database.
import { writeFileSync } from "node:fs";
import { SupabaseRepo } from "../src/repo.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { seasonStartYearUtc } from "../src/time.ts";
import { FOTMOB_CUPS, FOTMOB_LEAGUES, fotmobLeagueName, parseFotmobLeague, selectXgMatches } from "../src/pipeline/xgMatches.ts";
import type { FotmobMatch } from "../src/pipeline/xgMatches.ts";
import { FOTMOB_STEALTH_HEADERS } from "./step1-fetch-raw-xg-fotmob.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const clubs = await repo.loadClubs();
const matcher = new ClubMatcher(clubs, await repo.loadAliases());
const nameOf = new Map(clubs.map((c) => [c.club_id, c.club_name]));
const season = e.SEASON || seasonStartYearUtc(new Date());
const out = new URL("../data/xg-matches.json", import.meta.url);

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const PAGE_HEADERS = { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" };
/** Trang Next.js: <script id="__NEXT_DATA__"> -> props.pageProps. null neu khong doc duoc. */
function pageProps(html: string): unknown {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  try { return raw ? JSON.parse(raw)?.props?.pageProps ?? null : null; } catch { return null; }
}

const all: { league: string; m: FotmobMatch }[] = [];
for (const [league, id] of Object.entries(FOTMOB_LEAGUES)) {
  let got = false;
  // 1) API JSON (FotMob da doi/chan: 404 + 403 trong log 18/12/2026)  2) trang HTML cong khai cua giai, doc __NEXT_DATA__ -> pageProps.fixtures.allMatches
  const tries: { url: string; html: boolean }[] = [
    { url: `https://www.fotmob.com/api/leagues?id=${id}`, html: false },
    { url: `https://www.fotmob.com/api/data/leagues?id=${id}`, html: false },
    { url: `https://www.fotmob.com/leagues/${id}/overview/league`, html: true },
    { url: `https://www.fotmob.com/leagues/${id}/fixtures/league`, html: true },
  ];
  for (const { url, html } of tries) {
    try {
      const r = await fetch(url, { headers: html ? PAGE_HEADERS : FOTMOB_STEALTH_HEADERS, signal: AbortSignal.timeout(20000), redirect: "follow" });
      if (!r.ok) { console.log(`${league} ${url}: HTTP ${r.status}`); continue; }
      const json = html ? pageProps(await r.text()) : await r.json();
      const ms = parseFotmobLeague(json);
      console.log(`${league}: ${ms.length} tran da xong (${url})`);
      if (ms.length === 0) console.log(`  khoa cap 1 cua JSON: ${Object.keys(json ?? {}).join(",")}`);
      else { for (const m of ms) all.push({ league, m }); got = true; break; }
    } catch (x) { console.log(`${league} ${url}: LOI ${x instanceof Error ? x.message : x}`); }
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!got) console.log(`${league}: KHONG lay duoc danh sach tran`);
}
for (const [cup, c] of Object.entries(FOTMOB_CUPS)) {
  try {
    const r = await fetch(`https://www.fotmob.com/leagues/${c.id}/overview/league`, { headers: PAGE_HEADERS, signal: AbortSignal.timeout(20000) });
    const json = r.ok ? pageProps(await r.text()) : null;
    const name = fotmobLeagueName(json);
    if (!c.name.test(name)) { console.log(`${cup}: BO QUA, HTTP ${r.status}, ma ${c.id} tra ve giai "${name}"`); continue; }
    const ms = parseFotmobLeague(json);
    console.log(`${cup}: ${ms.length} tran da xong`);
    for (const m of ms) all.push({ league: cup, m });
  } catch (x) { console.log(`${cup}: LOI ${x instanceof Error ? x.message : x}`); }
  await new Promise((r) => setTimeout(r, 400));
}
const rep = selectXgMatches(all, (n, lg) => { const id = matcher.match(n, FOTMOB_CUPS[lg]?.nation ?? lg); return id ? nameOf.get(id) ?? null : null; }, `${season}-07-01`, Number(e.XG_PER_TEAM) || 20);
console.log(`Chon ${rep.matches.length} tran. Ten doi khong ghep duoc (them vao team_aliases neu la CLB trong 166 CLB):`);
console.log(JSON.stringify(Object.entries(rep.unmatched).sort((a, b) => b[1] - a[1]).slice(0, 40)));
if (rep.matches.length === 0) { console.error("Khong co tran nao: xem log HTTP o tren."); process.exit(1); }
writeFileSync(out, JSON.stringify(rep.matches, null, 1));
console.log("Da ghi data/xg-matches.json");
