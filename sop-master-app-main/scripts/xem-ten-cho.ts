// Liet ke ten doi GD1 chua ghep duoc (bang team_aliases_pending) kem CLB gan nhat va SAN LENH SQL de dan vao Supabase SQL Editor.
// Chi doc database; khong tu y ghi. Bien: SUPABASE_URL, SUPABASE_SERVICE_KEY.
import { SupabaseRepo } from "../src/repo.ts";
import { ClubMatcher, normalizeName } from "../src/clubMatch.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const clubs = await repo.loadClubs();
const r = await fetch(`${e.SUPABASE_URL}/rest/v1/team_aliases_pending?select=alias,provider,league_code,seen_count&order=last_seen.desc&limit=300`, { headers: { apikey: e.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${e.SUPABASE_SERVICE_KEY}` } });
if (!r.ok) throw new Error(`doc team_aliases_pending that bai: HTTP ${r.status}`);
const pending = (await r.json()) as { alias: string; provider: string; league_code: string | null; seen_count: number }[];
const matcher = new ClubMatcher(clubs, await repo.loadAliases());
const H = { apikey: e.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${e.SUPABASE_SERVICE_KEY}` };
// Ten da ghep duoc bang bang team_aliases hien tai la ton du tu lan chay truoc: tu xoa khoi hang cho.
const stale = pending.filter((p) => matcher.match(p.alias, p.league_code ?? undefined) !== null);
for (const p of stale) await fetch(`${e.SUPABASE_URL}/rest/v1/team_aliases_pending?alias=eq.${encodeURIComponent(p.alias)}&provider=eq.${encodeURIComponent(p.provider)}`, { method: "DELETE", headers: H }).catch(() => undefined);
if (stale.length) console.log(`Da don ${stale.length} ten ton du (nay da ghep duoc): ${stale.map((p) => `"${p.alias}"`).join(", ")}\n`);
pending.splice(0, pending.length, ...pending.filter((p) => !stale.includes(p)));
if (pending.length === 0) { console.log("Khong con ten nao dang cho: moi ten doi deu da ghep."); process.exit(0); }

const sc = (a: string[], b: string[]): number => { const sb = new Set(b); return a.filter((t) => sb.has(t) && t.length >= 3).length / Math.max(a.length, b.length, 1); };
const q = (s: string): string => s.replace(/'/g, "''");
const sql: string[] = [], names = new Set<string>();
console.log(`${pending.length} ten chua ghep:\n`);
for (const p of pending) {
  const toks = normalizeName(p.alias);
  const pool = clubs.filter((c) => !p.league_code || c.competition_tags.includes(p.league_code));
  const top = pool.map((c) => ({ c, s: Math.max(sc(toks, normalizeName(c.club_name)), toks.length && normalizeName(c.club_name).length ? (normalizeName(c.club_name).join(" ").includes(toks.join(" ")) || toks.join(" ").includes(normalizeName(c.club_name).join(" ")) ? 0.6 : 0) : 0) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3);
  console.log(`- "${p.alias}" (${p.provider}, giai ${p.league_code ?? "?"}, gap ${p.seen_count} lan) -> ${top.length ? top.map((x) => `${x.c.club_name} [${x.c.club_id}]`).join(" | ") : "khong co ung vien (CLB ngoai 166 doi?)"}`);
  if (top.length) { sql.push(`  ('${q(p.alias)}', '${top[0].c.club_id}', 'duyet')   -- ${top[0].c.club_name}: KIEM TRA LAI truoc khi chay`); names.add(`'${q(p.alias)}'`); }
}
if (sql.length) {
  console.log("\n=== SAN LENH SQL (dan vao Supabase > SQL Editor; xoa dong sai truoc khi Run) ===");
  console.log(`insert into team_aliases (alias, club_id, source) values\n${sql.join(",\n")}\non conflict (alias) do nothing;`);
  console.log(`\ndelete from team_aliases_pending where alias in (${[...names].join(", ")});`);
}
