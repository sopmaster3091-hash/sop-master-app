// Hen cao bu keo: GD1 thieu keo thi ghi gio hen vao api_cache; Cloudflare Worker den gio moi goi GitHub. Khong ton phut cho.
export const BUKEO_WAIT_MIN = 30;
const KEY = "bukeo", EXPIRE_H = 12;
export interface BuKeoDb { url: string; key: string; fetchImpl?: typeof fetch }

const call = (db: BuKeoDb, path: string, init: RequestInit = {}) => (db.fetchImpl ?? fetch.bind(globalThis))(`${db.url.replace(/\/$/, "")}/rest/v1/api_cache${path}`,
  { ...init, headers: { apikey: db.key, authorization: `Bearer ${db.key}`, "content-type": "application/json", ...(init.headers ?? {}) } });

async function save(db: BuKeoDb, due: string | null, now: Date) {
  const r = await call(db, "?on_conflict=key", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ key: KEY, value: { due }, updated_at: now.toISOString() }]) });
  if (!r.ok) throw new Error(`api_cache: ${r.status} ${await r.text()}`);
}
export const henBuKeo = (db: BuKeoDb, now: Date) => save(db, new Date(now.getTime() + BUKEO_WAIT_MIN * 60000).toISOString(), now);

/** Den gio hen thi goi `dispatch`; goi duoc moi xoa hen (loi thi nhip sau goi lai). Qua 12 gio thi bo. */
export async function chayBuKeoDenHen(db: BuKeoDb, now: Date, dispatch: () => Promise<{ ok: boolean }>): Promise<boolean> {
  const r = await call(db, `?key=eq.${KEY}&select=value`);
  if (!r.ok) throw new Error(`api_cache: ${r.status}`);
  const due = ((await r.json()) as { value?: { due?: string | null } }[])[0]?.value?.due;
  if (!due || Date.parse(due) > now.getTime()) return false;
  if (now.getTime() - Date.parse(due) <= EXPIRE_H * 3600000 && !(await dispatch()).ok) return false;
  await save(db, null, now);
  return true;
}
