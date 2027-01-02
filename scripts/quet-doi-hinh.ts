// Quet hang ngay: (1) chuyen nhuong cua 166 CLB trong ky chuyen nhuong; (2) phut doi U / doi tuyen / giao huu
// cua cau thu cac CLB sap da (72 gio). Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY, TAT_CA=1 (moi CLB).
import { writeFileSync } from "node:fs";
import { SupabaseRepo } from "../src/repo.ts";
import { ClubMatcher } from "../src/clubMatch.ts";
import { pagePropsOf } from "../src/providers/fotmobReferee.ts";
import { canonPlayerId } from "../src/providers/playerKey.ts";
import { playerMatches, teamPage } from "../src/providers/fotmobSquad.ts";
import { kindOfExtra, nameKey } from "../src/pipeline/extraMinutes.ts";
import { MINUTE_COMPS } from "../src/pipeline/minuteComps.ts";

// Ky dong 2027: 5 giai lon mo 1-2/1, dong 1-2/2; mot so nuoc khac (Tho Nhi Ky, Bo Dao Nha) dong tre hon, toi ~6/2.
// Ky he: them dong moi khi co lich chinh thuc.
const WINDOWS: [string, string][] = [["2027-01-01", "2027-02-08"]];
const APPLY_FROM = "2026-12-06";   // danh sach goc club_players cap nhat ngay nay

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const matcher = new ClubMatcher(await repo.loadClubs(), await repo.loadAliases());

async function db(path: string, method = "GET", body?: unknown): Promise<any> {
  const r = await fetch(`${e.SUPABASE_URL!.replace(/\/$/, "")}/rest/v1/${path}`, { method, body: body ? JSON.stringify(body) : undefined,
    headers: { apikey: e.SUPABASE_SERVICE_KEY!, authorization: `Bearer ${e.SUPABASE_SERVICE_KEY}`, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" } });
  if (!r.ok) throw new Error(`supabase ${method} ${path}: ${r.status} ${await r.text()}`);
  return method === "GET" ? r.json() : null;
}
const page = async (url: string): Promise<any> => {
  await new Promise((ok) => setTimeout(ok, 250));
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    return r.ok ? pagePropsOf(await r.text()) : null;
  } catch { return null; }
};

const now = Date.now(), today = new Date(now).toISOString().slice(0, 10), since = new Date(now - 60 * 86400000).toISOString().slice(0, 10);
const teamOf = new Map<string, number>(), playing = new Set<string>();
for (const id of Object.values(MINUTE_COMPS)) {
  const props = await page(`https://www.fotmob.com/leagues/${id}/overview/league`);
  for (const m of props?.fixtures?.allMatches ?? props?.matches?.allMatches ?? []) {
    const ko = Date.parse(m?.status?.utcTime);
    for (const s of [m.home, m.away]) {
      const club = matcher.match(s.longName || s.name);
      if (!club) continue;
      teamOf.set(club, Number(s.id));
      if (!m.status?.cancelled && ko > now && ko < now + 72 * 3600000) playing.add(club);
    }
  }
}
const clubOf = new Map([...teamOf].map(([c, t]) => [t, c]));
const inWindow = WINDOWS.some(([a, b]) => today >= a && today <= b);
const news: string[] = [];
let players = 0, rows = 0, failed = 0, clubs = 0;

for (const [club, team] of teamOf) {
  const wantMinutes = e.TAT_CA === "1" || playing.has(club);
  if (!inWindow && !wantMinutes) continue;
  const t = teamPage(await page(`https://www.fotmob.com/teams/${team}/squad/x`), team);
  if (!t) { failed++; continue; }
  clubs++;

  if (inWindow) for (const x of t.transfers.filter((x) => x.date >= APPLY_FROM && x.date <= today)) {
    const key = `fm_player_id=eq.${x.fm_id}&club_id=eq.${club}&direction=eq.${x.dir}&effective_date=eq.${x.date}`;
    if ((await db(`player_transfers?select=fm_player_id&${key}`)).length) continue;
    const mine: { player_key: string; player_name: string }[] = await db(`club_players?select=player_key,player_name&club_id=eq.${club}`);
    const hit = mine.filter((p) => nameKey(p.player_name) === nameKey(x.name));
    if (x.dir === "out") for (const p of hit) await db(`club_players?player_key=eq.${encodeURIComponent(p.player_key)}`, "PATCH", { is_active: false, updated_at: new Date().toISOString() });
    else {
      const slug = x.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      await db("club_players?on_conflict=player_key", "POST", [{ player_key: hit[0]?.player_key ?? `${club}:${slug}`, club_id: club, player_name: hit[0]?.player_name ?? x.name,
        position_group: x.position, is_active: true, source: "FotMob chuyen nhuong", updated_at: new Date().toISOString() }]);
    }
    // Ghi nhat ky SAU CUNG: loi giua chung thi lan sau lam lai.
    await db("player_transfers", "POST", [{ fm_player_id: x.fm_id, club_id: club, direction: x.dir, effective_date: x.date, player_name: x.name,
      other_team: x.other, other_club_id: clubOf.get(x.otherFmId ?? -1) ?? null, on_loan: x.onLoan }]);
    news.push(`${x.date}  ${club}: ${x.dir === "in" ? "DEN" : "DI"} ${x.name} (${x.dir === "in" ? "tu" : "sang"} ${x.other}${x.onLoan ? ", cho muon" : ""})`);
  }

  if (wantMinutes) for (const p of t.squad) {
    const m = playerMatches(await page(`https://www.fotmob.com/players/${p.fm_id}/x`));
    if (!m) { failed++; continue; }
    players++;
    const out = m.filter((x) => x.date >= since).map((x) => ({ fm_player_id: p.fm_id, fm_match_id: x.fm_match_id, club_id: club,
      player_id: `af:${canonPlayerId(p.name, p.shirt)}`, player_name: p.name, match_date: x.date, minutes_played: Math.min(x.minutes, 130),
      competition_kind: kindOfExtra(x, team, p.nationalTeamId), team_name: x.teamName, league_name: x.leagueName }));
    if (out.length) await db("player_extra_minutes?on_conflict=fm_player_id,fm_match_id", "POST", out);
    rows += out.length;
  }
}
if (news.length) writeFileSync("chuyen-nhuong.txt", `${news.length} thay doi:\n${news.sort().join("\n")}\n`);
console.log(`Xong: ${clubs} CLB, ${players} cau thu, ${rows} dong phut, ${news.length} chuyen nhuong moi, ${failed} trang loi. Khong tim thay ma doi: ${166 - teamOf.size}`);
if (!clubs && (inWindow || playing.size)) process.exit(1);
if (failed > (clubs + players) / 5) process.exit(1);
