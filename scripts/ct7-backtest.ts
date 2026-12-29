// Cao FotMob (8 giai, mua hien tai) roi backtest CT7. Khong doc/ghi database. Ket qua: ct7-ket-qua.txt (gui mail) + ct7-du-lieu.json.
import { writeFileSync } from "node:fs";
import { pagePropsOf } from "../src/providers/fotmobReferee.ts";
import { FOTMOB_LEAGUES } from "../src/pipeline/xgMatches.ts";
import { buildRows, parseMatch, report } from "../src/pipeline/ct7.ts";
import type { M } from "../src/pipeline/ct7.ts";

const wait = Number(process.env.CT7_DELAY_MS ?? 400), deadline = Date.now() + 45 * 60000;
const page = async (url: string): Promise<any> => {
  for (let i = 0; i < 2; i++) {
    await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return pagePropsOf(await r.text());
    } catch { /* thu lai */ }
  }
  return null;
};
const finish = (text: string, code: number) => { writeFileSync("ct7-ket-qua.txt", text + "\n"); console.log(text); process.exitCode = code; };

async function main() {
  const list: { id: string; date: string; teams: [string, string] }[] = [], notes: string[] = [];
  for (const [league, id] of Object.entries(FOTMOB_LEAGUES)) {
    const props = await page(`https://www.fotmob.com/leagues/${id}/overview/league`);
    const all = (props?.fixtures?.allMatches ?? props?.matches?.allMatches ?? []).filter((m: any) => m?.status?.finished && !m?.status?.cancelled);
    if (!all.length) notes.push(`${league}: khong doc duoc lich`);
    for (const m of all) list.push({ id: String(m.id), date: String(m.status.utcTime), teams: [String(m.home.id), String(m.away.id)] });
  }
  if (!list.length) return finish(`CT7 THAT BAI: khong doc duoc lich tran nao tu FotMob.\n${notes.join("\n")}`, 1);
  const matches: M[] = [], seen: Record<string, number> = {}, keys = new Set<string>();
  let tried = 0;
  for (const x of list) {
    if (Date.now() > deadline) { notes.push(`Het 45 phut: con ${list.length - tried} tran chua cao`); break; }
    tried++;
    const p = await page(`https://www.fotmob.com/match/${x.id}`);
    const m = String(p?.general?.matchId) === x.id ? parseMatch(p, x.id, x.date, x.teams, seen, keys) : null;
    if (m) matches.push(m);
    if (tried === 40) {
      const lack = ["xg", "xa", "tackles", "interceptions", "clearances"].filter((n) => !seen[n]);
      if (!matches.length || lack.length)
        return finish(`CT7 THAT BAI sau 40 tran: ${matches.length} tran doc duoc, thieu chi so: ${lack.join(", ") || "khong"}.\nTen chi so FotMob dang dung (gui lai cho Claude):\n${[...keys].join("\n")}`, 1);
    }
  }
  writeFileSync("ct7-du-lieu.json", JSON.stringify(matches));
  const lack = ["xg", "xa", "tackles", "interceptions", "clearances"].filter((n) => !seen[n]);
  if (lack.length || matches.length < tried * 0.8) return finish(`CT7 THAT BAI: doc duoc ${matches.length}/${tried} tran, thieu chi so: ${lack.join(", ") || "khong"}.\n${[...keys].join("\n")}`, 1);
  finish([`KET QUA BACKTEST CT7 - doc duoc ${matches.length}/${tried} tran`, ...notes, "", report(buildRows(matches))].join("\n"), 0);
}
await main().catch((x) => finish(`CT7 THAT BAI: ${x instanceof Error ? x.stack : x}`, 1));
