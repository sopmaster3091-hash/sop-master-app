// Nap bang xep hang (league_standings, cup_league_phase) vao Supabase tu mot file JSON, vd data/standings-20261214.json.
// Dung: node --experimental-strip-types scripts/load-standings.ts data/standings-20261214.json [--dry-run]
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY (giong cac script khac). --dry-run chi kiem tra, khong ghi.
// updated_at cua moi dong = as_of cua nguon, de GD2 biet bang cu hon tran vua xong hay chua (khong dung gio nap).
import { readFileSync } from "node:fs";
import { supabaseAuthHeaders } from "../src/keys.ts";

export interface StandingsFile {
  season: string;
  competitions: { league_code: string; table: "league_standings" | "cup_league_phase"; as_of: string; season_matches: number; source: string;
    rows: { position: number; team_id: string; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; goal_diff: number; points: number }[] }[];
}

/** Kiem tra tinh nhat quan cua file. Tra ve danh sach loi (rong = hop le). Ham thuan, co test. */
export function validateStandings(f: StandingsFile): string[] {
  const errs: string[] = [];
  const need: Record<string, number> = { EPL: 20, LALIGA: 20, SERIE_A: 20, BUNDESLIGA: 18, LIGUE_1: 18, C1: 36, C2: 36, C3: 36 };
  for (const c of f.competitions) {
    if (need[c.league_code] !== undefined && c.rows.length !== need[c.league_code]) errs.push(`${c.league_code}: ${c.rows.length} doi, can ${need[c.league_code]}`);
    if (Number.isNaN(Date.parse(c.as_of))) errs.push(`${c.league_code}: as_of khong hop le`);
    const seen = new Set<string>();
    let gf = 0, ga = 0, prevPts = Infinity;
    c.rows.forEach((r, i) => {
      const k = `${c.league_code} ${r.team_id}`;
      if (seen.has(r.team_id)) errs.push(`${k}: trung doi`);
      seen.add(r.team_id);
      if (r.position !== i + 1) errs.push(`${k}: position ${r.position} != ${i + 1}`);
      if (r.won + r.drawn + r.lost !== r.played) errs.push(`${k}: W+D+L != so tran`);
      if (3 * r.won + r.drawn !== r.points) errs.push(`${k}: 3W+D != diem`);
      if (r.gf - r.ga !== r.goal_diff) errs.push(`${k}: GF-GA != goal_diff`);
      if (r.played > c.season_matches) errs.push(`${k}: so tran vuot ${c.season_matches}`);
      if (r.points > prevPts) errs.push(`${k}: diem cao hon hang tren`);
      prevPts = r.points; gf += r.gf; ga += r.ga;
    });
    if (gf !== ga) errs.push(`${c.league_code}: tong ban thang ${gf} != tong ban thua ${ga}`);
  }
  return errs;
}

async function main() {
  const file = process.argv[2];
  const dry = process.argv.includes("--dry-run");
  if (!file || file.startsWith("--")) throw new Error("Dung: load-standings.ts <file.json> [--dry-run]");
  const f = JSON.parse(readFileSync(file, "utf-8")) as StandingsFile;
  const errs = validateStandings(f);
  if (errs.length) { console.error("File khong hop le:\n- " + errs.join("\n- ")); process.exit(1); }

  const e = process.env;
  const hasEnv = !!(e.SUPABASE_URL && e.SUPABASE_SERVICE_KEY);
  if (!hasEnv && !dry) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
  const base = (e.SUPABASE_URL ?? "").replace(/\/$/, "") + "/rest/v1";
  const headers = { ...supabaseAuthHeaders(e.SUPABASE_SERVICE_KEY ?? ""), "content-type": "application/json" };

  // Moi team_id phai co trong clubs (khoa ngoai); bao ro doi nao thieu thay vi de Supabase tu choi ca lo.
  if (hasEnv) {
    const r0 = await fetch(`${base}/clubs?select=club_id&limit=1000`, { headers });
    if (!r0.ok) throw new Error(`doc clubs: ${r0.status} ${(await r0.text()).slice(0, 200)}`);
    const clubs = new Set(((await r0.json()) as { club_id: string }[]).map((x) => x.club_id));
    const missing = f.competitions.flatMap((c) => c.rows.filter((r) => !clubs.has(r.team_id)).map((r) => `${c.league_code}/${r.team_id}`));
    if (missing.length) { console.error("Thieu trong bang clubs:\n- " + missing.join("\n- ")); process.exit(1); }
  } else console.log("[dry-run] thieu SUPABASE_URL/SUPABASE_SERVICE_KEY: chi kiem tra file, bo qua doi chieu bang clubs");

  for (const c of f.competitions) {
    const body = c.rows.map((r) => ({ league_code: c.league_code, season: f.season, team_id: r.team_id, position: r.position, played: r.played, points: r.points, goal_diff: r.goal_diff, updated_at: c.as_of }));
    if (dry) { console.log(`[dry-run] ${c.league_code} -> ${c.table}: ${body.length} dong, as_of ${c.as_of}`); continue; }
    const r = await fetch(`${base}/${c.table}?on_conflict=league_code,season,team_id`, { method: "POST", headers: { ...headers, prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`ghi ${c.table} (${c.league_code}): ${r.status} ${(await r.text()).slice(0, 300)}`);
    console.log(`${c.league_code} -> ${c.table}: da ghi ${body.length} dong (as_of ${c.as_of})`);
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").slice(-1)[0])) await main();
