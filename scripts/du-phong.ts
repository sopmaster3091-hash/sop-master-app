// Thu du lieu du phong tu LiveScore (xG, ten HLV), kiem tra nguon chinh, bat/tat thay nguon va bao mail.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { SupabaseRepo } from "../src/repo.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { LiveScore, LS_WEB } from "../src/providers/liveScore.ts";
import { coachFromSquadHtml, mergeXg, slugOf, toBackupRow } from "../src/pipeline/backup.ts";
import type { LeagueCode } from "../src/providers/types.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
const k = e.SUPABASE_SERVICE_KEY;
const db = async (path: string, method = "GET", body?: unknown): Promise<any> => {
  const r = await fetch(`${e.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: k, authorization: `Bearer ${k}`, "content-type": "application/json",
    ...(method === "POST" ? { prefer: "resolution=merge-duplicates,return=minimal" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return method === "GET" ? r.json() : null;
};
const repo = new SupabaseRepo(e.SUPABASE_URL, k);
const matcher = new ClubMatcher(await repo.loadClubs(), await repo.loadAliases());
const clubs = (await db("clubs?select=club_id,club_name&limit=500")) as { club_id: string; club_name: string }[];
const nameOf = new Map(clubs.map((c) => [c.club_id, c.club_name]));
if (process.argv.includes("--da-gui")) {
  await db("system_flags?on_conflict=flag", "POST", [{ flag: "XG_SOURCE", active: false, details: { sent: JSON.parse(readFileSync("doi-nguon-da-bao.json", "utf8")) } }]);
  process.exit(0);
}
const ls = new LiveScore();
const LEAGUES: LeagueCode[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "C1", "C2", "C3"];
const iso = (ago: number) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);

const all = async (path: string): Promise<any[]> => {
  const out: any[] = [];
  for (let o = 0; ; o += 1000) { const page = (await db(`${path}&limit=1000&offset=${o}`)) as any[]; out.push(...page); if (page.length < 1000) return out; }
};
const stored = await all(`backup_xg?select=team,match_date,xg&match_date=gte.${iso(60)}&order=match_date.desc,team.asc`);
// Dong chua co xG (chi co ban thang) thi lan sau thu lay lai.
const have = new Set(stored.filter((r) => r.xg !== null).map((r) => `${r.team}|${r.match_date}`));
// Lan dau (bang trong) lay bu 45 ngay, sau do 5 ngay.
const days = stored.length ? 5 : 45;
const teams = new Map<string, { ls_team_id: string; ls_name: string }>();
let calls = 0, saved = 0, errors = 0;
for (let ago = 1; ago <= days; ago++) {
  for (const league of LEAGUES) {
    try {
      for (const f of await ls.fixturesOnDate(league, "2026-2027", iso(ago))) {
        const home = matcher.match(f.homeName, league), away = matcher.match(f.awayName, league);
        if (home && f.homeTeamId) teams.set(home, { ls_team_id: f.homeTeamId, ls_name: f.homeName });
        if (away && f.awayTeamId) teams.set(away, { ls_team_id: f.awayTeamId, ls_name: f.awayName });
        if (f.status !== "FT" || (!home && !away) || calls >= 500) continue;
        const h = home ? nameOf.get(home)! : f.homeName, a = away ? nameOf.get(away)! : f.awayName, date = f.kickoffUtc.slice(0, 10);
        if (have.has(`${h}|${date}`) || have.has(`${a}|${date}`)) continue;
        calls++;
        const x = await ls.xgFor(f);
        if (!x && (f.goalsHome === null || f.goalsAway === null)) continue;
        const row = (team: string, opponent: string, isHome: boolean) => ({ team, match_date: date, opponent,
          xg: x ? (isHome ? x.home : x.away) : null, xga: x ? (isHome ? x.away : x.home) : null,
          gf: isHome ? f.goalsHome : f.goalsAway, ga: isHome ? f.goalsAway : f.goalsHome });
        const rows = [...(home ? [row(h, a, true)] : []), ...(away ? [row(a, h, false)] : [])];
        await db("backup_xg?on_conflict=team,match_date", "POST", rows);
        saved += rows.length;
      }
    } catch (err) { errors++; console.log(`du phong xG ${league} ${iso(ago)}: ${(err as Error).message}`); }
  }
}
console.log(`Du phong xG: them ${saved} dong, loi ${errors}`);
if (teams.size) await db("backup_coach?on_conflict=club_id", "POST", [...teams].map(([club_id, t]) => ({ club_id, ...t })));

// Ten HLV: moi ngay lam moi 30 CLB cu nhat.
const due = (await db("backup_coach?select=club_id,ls_team_id,ls_name&ls_team_id=not.is.null&order=fetched_at.asc.nullsfirst&limit=30")) as any[];
let coaches = 0;
for (const t of due) {
  try {
    const r = await fetch(`${LS_WEB}/team/${slugOf(t.ls_name)}/${t.ls_team_id}/squad/`, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    const name = r.ok ? coachFromSquadHtml(await r.text()) : null;
    await db(`backup_coach?club_id=eq.${encodeURIComponent(t.club_id)}`, "PATCH", { fetched_at: new Date().toISOString(), ...(name ? { coach_name: name } : {}) });
    if (name) coaches++; else console.log(`du phong HLV ${t.ls_name}: HTTP ${r.status}, khong doc duoc`);
  } catch (err) { console.log(`du phong HLV ${t.ls_name}: ${(err as Error).message}`); }
  await new Promise((ok) => setTimeout(ok, 1000));
}
console.log(`Du phong HLV: doc duoc ${coaches}/${due.length}`);

// Bao khi co tran MOI (1-5 ngay truoc) phai lay tu du phong; moi tran chi bao mot lan.
const since = iso(8);
const backup = (await all(`backup_xg?select=team,match_date,opponent,xg,xga,gf,ga&match_date=gte.${since}&order=match_date.desc,team.asc`)).map(toBackupRow);
const primary = await repo.loadPrimaryXg(since);
const flag = ((await db("system_flags?flag=eq.XG_SOURCE&select=details")) as any[])[0];
const sent = new Set<string>(flag?.details?.sent ?? []);
const recent = mergeXg(primary, backup).filled.filter((x) => x.date >= iso(5) && x.date < iso(0));
const fresh = recent.filter((x) => !sent.has(`${x.team}|${x.date}`));
console.log(`Ghep xG: ${recent.length} dong lay tu du phong, ${fresh.length} dong moi.`);
if (fresh.length) {
  const list = (src: string) => fresh.filter((x) => x.source === src).map((x) => `- ${x.date} ${x.team} vs ${x.opponent}`);
  const ls = list("livescore"), goals = list("ban_thang");
  writeFileSync("doi-nguon.txt", ["DA THAY NGUON xG cho cac tran nguon chinh (FotMob) khong du ca hai doi:", "",
    ...(ls.length ? ["Lay xG LiveScore (ca hai doi):", ...ls, ""] : []), ...(goals.length ? ["Khong du xG, lay BAN THANG (ca hai doi):", ...goals] : [])].join("\n") + "\n");
  writeFileSync("doi-nguon-da-bao.json", JSON.stringify([...recent.map((x) => `${x.team}|${x.date}`)]));
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "switched=true\n");
}
