// Ngay nhan viec tu Transfermarkt, theo HTML that cua trang tim kiem va trang ban huan luyen (27/12/2026).
// Bi chan / doi cau truc thi tra null: khong doan, khong lach chan.
import { sameClub } from "../providers/nameMatch.ts";
import { samePerson } from "./coachCheck.ts";

const BASE = "https://www.transfermarkt.com";
const clean = (x: string) => x.replace(/&#039;/g, "'").replace(/&amp;/g, "&").trim();
/** Trang tim kiem: HLV trung ten va dang o dung CLB -> duong dan trang ban huan luyen. */
export function staffPathFrom(html: string, name: string, club: string): string | null {
  const grid = html.slice(Math.max(0, html.indexOf('id="coach-grid"'))).split("</table>")[0];
  for (const row of grid.split(/<tr class="(?:odd|even)">/).slice(1)) {
    const who = /<span class="name">([^<]+)<\/span>/.exec(row), at = /href="[^"]*?\/([^/"]+)\/startseite\/verein\/(\d+)[^"]*">\s*<img[^>]*title="([^"]+)"/.exec(row);
    if (who && at && samePerson(clean(who[1]), name) && sameClub(clean(at[3]), club)) return `/${at[1]}/mitarbeiter/verein/${at[2]}`;
  }
  return null;
}
/** Trang ban huan luyen: cac dong Manager / Caretaker Manager kem ngay Appointed. */
export function managersFrom(html: string): { name: string; since: string }[] {
  const out: { name: string; since: string }[] = [];
  for (const row of html.split('class="hauptlink">').slice(1)) {
    const m = /^\s*<a title="([^"]+)"[^>]*profil\/trainer\/\d+"[\s\S]*?<td>\s*(?:Caretaker )?Manager\s*<\/td>[\s\S]*?<td class="zentriert">\s*(\d{2})\/(\d{2})\/(\d{4})\s*<\/td>/.exec(row);
    if (m) out.push({ name: clean(m[1]), since: `${m[4]}-${m[3]}-${m[2]}` });
  }
  return out;
}
export async function coachSince(name: string, club: string, fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<string | null> {
  let status = 0;
  const get = async (url: string) => {
    const r = await fetchImpl(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    status = r.status;
    if (!r.ok) console.log(`Transfermarkt HTTP ${r.status}`);
    await new Promise((ok) => setTimeout(ok, 3000));
    return r.ok ? r.text() : "";
  };
  try {
    const one = name.split(" / ")[0];
    const search = await get(`${BASE}/schnellsuche/ergebnis/schnellsuche?query=${encodeURIComponent(one)}`);
    const path = staffPathFrom(search, one, club);
    if (path) {
      const since = managersFrom(await get(BASE + path)).find((m) => samePerson(m.name, one))?.since ?? null;
      if (!since) console.log(`Transfermarkt: ${one} / ${club}: trang ban huan luyen HTTP ${status}, khong doc duoc ngay`);
      return since;
    }
    console.log(`Transfermarkt: ${one} / ${club}: khong khop (HTTP ${status}, ${search.length} ky tu, bang HLV: ${search.includes('id="coach-grid"') ? "co" : "khong"})`);
  } catch (err) { console.log(`Transfermarkt loi: ${(err as Error).message}`); }
  return null;
}
