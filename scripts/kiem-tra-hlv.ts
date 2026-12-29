// HLV_DRY=1: chi in, khong ghi. HLV_MAX (mac dinh 10): nhieu thay doi hon thi khong ghi gi, de nguoi kiem tra.
import { coachFromProps, samePerson, teamOf, teamsFromLeague, type Coach } from "../src/pipeline/coachCheck.ts";
import { writeFileSync, appendFileSync, mkdirSync } from "node:fs";
import { coachSince } from "../src/pipeline/coachLookup.ts";
import { coachKey } from "../src/pipeline/h2hContext.ts";
import { pagePropsOf } from "../src/providers/fotmobReferee.ts";
import { FOTMOB_LEAGUES } from "../src/pipeline/xgMatches.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
const db = async (path: string, method = "GET", body?: unknown, prefer = ""): Promise<any> => {
  const k = e.SUPABASE_SERVICE_KEY!;
  const r = await fetch(`${e.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: k, authorization: `Bearer ${k}`, "content-type": "application/json", ...(prefer ? { prefer } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return method === "GET" ? r.json() : null;
};
const page = async (url: string): Promise<any> => {
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    return r.ok ? pagePropsOf(await r.text()) : null;
  } catch { return null; }
};
const teams = new Map<number, { id: number; name: string }>();
for (const id of Object.values(FOTMOB_LEAGUES)) for (const t of teamsFromLeague(await page(`https://www.fotmob.com/leagues/${id}/overview/league`))) teams.set(t.id, t);
const clubs = await db("clubs?select=club_id,club_name,head_coach,coach_since,coach_nationality,formation_start,formation_build,style_note,ppda_baseline&limit=500");
const changes: { club: any; coach: Coach }[] = [];
let read = 0;
// HLV_SKIP = club_id cach nhau dau phay: CLB co dong HLV hoac nguon ghi sai, khong tu thay.
const skip = new Set((e.HLV_SKIP ?? "").split(",").map((x) => x.trim()).filter(Boolean));
const unread: string[] = [];
const backup = new Map<string, string>(((await db("backup_coach?select=club_id,coach_name&coach_name=not.is.null&limit=500").catch(() => [])) as any[]).map((r) => [r.club_id, r.coach_name]));
const usedBackup: string[] = [];
const fallback = (club: any): Coach | null => {
  const name = backup.get(club.club_id);
  if (!name) return null;
  usedBackup.push(`- ${club.club_name}: ${name}`);
  return { name, country: null };
};
for (const club of clubs) {
  const t = teamOf([...teams.values()], club.club_name);
  if (skip.has(club.club_id)) continue;
  const coach = (t ? coachFromProps(await page(`https://www.fotmob.com/teams/${t.id}/squad`)) : null) ?? fallback(club);
  await new Promise((ok) => setTimeout(ok, 500));
  if (!coach) { unread.push(club.club_name); continue; }
  read++;
  if (club.head_coach && samePerson(club.head_coach, coach.name)) continue;
  changes.push({ club, coach });
}
console.log(`HLV: doc duoc ${read}/${clubs.length} CLB, khac ${changes.length}`);
for (const c of changes) console.log(`  ${c.club.club_name} [${c.club.club_id}]: ${c.club.head_coach ?? "(trong)"} -> ${c.coach.name}`);
if (unread.length) console.log(`HLV: khong doc duoc: ${unread.join(", ")}`);
if (!read) throw new Error("khong doc duoc HLV nao: nguon loi hoac doi cau truc");
const FIELDS = ["coach_nationality", "formation_start", "formation_build", "style_note", "ppda_baseline"] as const;
if (e.HLV_DRY === "1") {
  // Luu 3 trang Transfermarkt dau tien de doi chieu cau truc that voi bo doc.
  let saved = 0;
  const keep: typeof fetch = async (url, init) => {
    const r = await fetch(url, init);
    if (saved < 3) { mkdirSync("debug", { recursive: true }); writeFileSync(`debug/tm-${++saved}.html`, await r.clone().text()); }
    return r;
  };
  for (const { club, coach } of changes) console.log(`  [thu] ${club.club_name}: ngay nhan viec ${await coachSince(coach.name, club.club_name, keep)}`);
  process.exit(0);
}
// Khong lay duoc ngay nhan viec thi CHUA ghi CLB do (tranh ghi ngay sai).
const held: string[] = [];
const sinceOf = new Map<string, string>();
for (const { club, coach } of changes) {
  const since = await coachSince(coach.name, club.club_name);
  if (since) sinceOf.set(club.club_id, since);
  else held.push(`- ${club.club_name} (club_id ${club.club_id}): ${club.head_coach ?? "(trong)"} -> ${coach.name}`);
}
changes.splice(0, changes.length, ...changes.filter((c) => sinceOf.has(c.club.club_id)));
if (held.length) console.log(`HLV: chua ghi ${held.length} CLB vi khong co ngay nhan viec:\n${held.join("\n")}`);
if (changes.length > (Number(e.HLV_MAX) || 10)) throw new Error("qua nhieu thay doi, chua ghi gi. Kiem tra danh sach roi dat bien HLV_MAX.");
// 1. Luu ho so HLV dang co trong clubs (chi ghi o co du lieu, khong xoa thong tin cu).
const saveProfile = async (c: any) => {
  if (!c.head_coach) return;
  const known = Object.fromEntries(FIELDS.filter((f) => c[f] != null).map((f) => [f, c[f]]));
  await db("coach_profiles?on_conflict=coach_key", "POST", { coach_key: coachKey(c.head_coach), coach_name: c.head_coach, ...known, updated_at: new Date().toISOString() }, "resolution=merge-duplicates");
};
for (const c of clubs) await saveProfile(c);
const profiles: any[] = await db("coach_profiles?select=*&limit=2000");
const profileOf = (name: string) => {
  const exact = profiles.find((p) => p.coach_key === coachKey(name));
  const near = profiles.filter((p) => samePerson(p.coach_name, name));
  return exact ?? (near.length === 1 ? near[0] : null);
};
// 2. Thay HLV: lay ho so san co, thieu thi de trong.
for (const { club, coach } of changes) {
  const id = encodeURIComponent(club.club_id), p = profileOf(coach.name), since = sinceOf.get(club.club_id)!;
  await db("coach_changes", "POST", { club_id: club.club_id, old_coach: club.head_coach, new_coach: coach.name, effective_date: since, source_url: "https://www.fotmob.com" });
  await db(`coach_tenures?club_id=eq.${id}&end_date=is.null`, "PATCH", { end_date: since });
  await db("coach_tenures", "POST", { club_id: club.club_id, coach_key: coachKey(coach.name), coach_name: coach.name, start_date: since, source: "transfermarkt/wikipedia" });
  const next = { head_coach: coach.name, coach_since: since, coach_nationality: p?.coach_nationality ?? coach.country,
    formation_start: p?.formation_start ?? null, formation_build: p?.formation_build ?? null, style_note: p?.style_note ?? null, ppda_baseline: p?.ppda_baseline ?? null };
  await db(`clubs?club_id=eq.${id}`, "PATCH", { ...next, updated_at: new Date().toISOString() });
  Object.assign(club, next);
}
// 3. CLB tung doi HLV ma con thieu: gui mail cho den khi du.
const changed = new Set([...changes.map((c) => c.club.club_id), ...(await db("coach_changes?select=club_id&limit=2000")).map((x: any) => x.club_id)]);
const missing: string[] = [];
for (const c of clubs.filter((x: any) => changed.has(x.club_id))) {
  if (!c.coach_since && !changes.some((x) => x.club.club_id === c.club_id)) {
    const since = await coachSince(c.head_coach, c.club_name);
    if (since) {
      c.coach_since = since;
      await db(`clubs?club_id=eq.${encodeURIComponent(c.club_id)}`, "PATCH", { coach_since: since });
      await db("coach_tenures", "POST", { club_id: c.club_id, coach_key: coachKey(c.head_coach), coach_name: c.head_coach, start_date: since, source: "transfermarkt/wikipedia" });
    }
  }
  await saveProfile(c);
  const m = ["coach_since", ...FIELDS].filter((f) => c[f] == null);
  if (m.length) missing.push(`- ${c.club_name} (club_id ${c.club_id}), HLV ${c.head_coach}: thieu ${m.join(", ")}`);
}
console.log(`HLV: da cap nhat ${changes.length} CLB, con thieu thong tin ${missing.length}`);
if (missing.length || held.length || usedBackup.length) {
  writeFileSync("coach-alert.txt", `${usedBackup.length ? `DA THAY NGUON ten HLV: FotMob -> LiveScore (du phong) cho:\n${usedBackup.join("\n")}\n\n` : ""}${held.length ? `CHUA GHI (khong lay duoc ngay nhan viec tu Transfermarkt lan Wikipedia):\n${held.join("\n")}\n\n` : ""}Can bo sung trong Supabase, bang clubs (khong tim duoc tu dong):\n${missing.join("\n")}\n`);
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "coach_alert=true\n");
}
