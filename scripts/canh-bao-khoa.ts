// Bao mail khi he thong bi khoa (ngay) hoac co loi moi trong error_events (gop, toi da 3 gio mot mail).
// Buoc 1 ghi lock-alert.txt; gui mail xong chay --da-gui de danh dau, khong gui lap.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { supabaseAuthHeaders } from "../src/keys.ts";
import { errorMail, lockMail, type ErrorRow, type FlagRow } from "../src/lockAlert.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const base = `${e.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`, auth = supabaseAuthHeaders(e.SUPABASE_SERVICE_KEY), json = { ...auth, "content-type": "application/json" };
const get = async <T>(path: string): Promise<T> => { const r = await fetch(`${base}/${path}`, { headers: auth }); if (!r.ok) throw new Error(`doc ${path.split("?")[0]}: ${r.status}`); return (await r.json()) as T; };

if (process.argv.includes("--da-gui")) {
  if (!existsSync("alert-state.json")) process.exit(0);
  const sent = JSON.parse(readFileSync("alert-state.json", "utf8")) as { flags: FlagRow[]; upTo: string | null };
  for (const f of sent.flags) {
    const r = await fetch(`${base}/system_flags?flag=eq.${encodeURIComponent(f.flag)}&active=eq.true`, { method: "PATCH", headers: json, body: JSON.stringify({ details: { ...(f.details ?? {}), notified_at: new Date().toISOString() } }) });
    if (!r.ok) throw new Error(`danh dau ${f.flag}: ${r.status}`);
  }
  if (sent.upTo) {
    const r = await fetch(`${base}/system_flags?on_conflict=flag`, { method: "POST", headers: { ...json, prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ flag: "ERROR_MAIL", active: false, details: { up_to: sent.upTo, sent_at: new Date().toISOString() } }]) });
    if (!r.ok) throw new Error(`danh dau loi da gui: ${r.status} ${await r.text()}`);
  }
} else {
  const flags = (await get<FlagRow[]>("system_flags?active=eq.true&select=flag,reason,set_at,details")).filter((f) => f.flag !== "XG_SOURCE" && !f.details?.notified_at);   // XG_SOURCE co mail rieng (du-phong.ts)
  const mark = (await get<{ details: { up_to?: string; sent_at?: string } | null }[]>("system_flags?flag=eq.ERROR_MAIL&select=details"))[0]?.details;
  const throttled = !!mark?.sent_at && Date.now() - Date.parse(mark.sent_at) < 3 * 3600000;
  const since = mark?.up_to ?? new Date(Date.now() - 86400000).toISOString();
  const errors = throttled ? [] : await get<ErrorRow[]>(`error_events?select=error_code,stage,match_id,occurred_at,details&occurred_at=gt.${encodeURIComponent(since)}&order=occurred_at.asc&limit=1000`);
  const body = [flags.length ? lockMail(flags) : "", errors.length ? errorMail(errors) : ""].filter(Boolean).join("\n");
  if (body) {
    writeFileSync("lock-alert.txt", body);
    writeFileSync("alert-state.json", JSON.stringify({ flags, upTo: errors.at(-1)?.occurred_at ?? null }));
    if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "locked=true\n");
    console.log(body);
  } else console.log("Khong co khoa hay loi moi can bao.");
}
