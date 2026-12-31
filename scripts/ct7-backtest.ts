// Cao FotMob (8 giai, mua hien tai) roi backtest CT7. Du moc 100 tran thi ghi de xuat vao coef_runs, cho duyet qua mail. Ket qua: ct7-ket-qua.txt (gui mail) + ct7-du-lieu.json.
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { coefStore, dueBlock } from "../src/coefRuns.ts";
import { pagePropsOf } from "../src/providers/fotmobReferee.ts";
import { FOTMOB_LEAGUES } from "../src/pipeline/xgMatches.ts";
import { buildRows, parseMatch, report } from "../src/pipeline/ct7.ts";
import type { M, Row } from "../src/pipeline/ct7.ts";
import { learnCoefs } from "../src/pipeline/learnCoefs.ts";
import { hocLieuText, loadHocLieu } from "../src/pipeline/hocLieu.ts";
import { DEFAULT_COEFS } from "../engine/rqi.ts";
import { SupabaseRepo } from "../src/repo.ts";

const DUYET_URL = "https://sop-master-app.sopmaster3091.workers.dev/api/duyet";
/** Du khoi 100 tran moi thi ghi de xuat cho duyet; chua du thi chi bao cao (hoac gui lai link dang cho). */
async function learn(rows: Row[]): Promise<string> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return "Tu hoc: thieu SUPABASE_URL / SUPABASE_SERVICE_KEY, bo qua.";
  try {
    const store = coefStore(url, key), n = await store.audited(), last = await store.last(), due = dueBlock(n, last?.id ?? 0);
    const link = (id: number, t: string) => `BAM DE DUYET HOAC TU CHOI: ${DUYET_URL}?id=${id}&t=${t}`;
    if (!due) return [`Bo dem: ${n} tran kiem toan, chua toi moc moi.`, last?.status === "cho_duyet" && last.token ? `${last.report}\n\n${link(last.id, last.token)}` : ""].join("\n");
    const current = (await new SupabaseRepo(url, key).getAbsenceCoefs()) ?? DEFAULT_COEFS;
    const r = learnCoefs(rows, current), token = r.changed ? randomUUID() : null, report = r.lines.join("\n");
    const cutoff = rows.map((x) => x.date).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? new Date().toISOString();
    await store.add({ id: due, cutoff, audited: n, applied: false, status: r.changed ? "cho_duyet" : "khong_doi", token, coefs: r.coefs, report });
    return [`Bo dem: ${n} tran kiem toan (moc ${due * 100}).`, report, "", token ? link(due, token) : "Khong co gi de duyet."].join("\n");
  } catch (e) { process.exitCode = 1; return `TU HOC LOI: ${e instanceof Error ? e.message : e}`; }
}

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
  const rows = buildRows(matches);
  const learned = await learn(rows);
  const su = process.env.SUPABASE_URL, sk = process.env.SUPABASE_SERVICE_KEY;
  const lessons = su && sk ? await loadHocLieu(su, sk).then(hocLieuText).catch(() => "Hoc lieu: khong doc duoc.") : "";
  finish([`KET QUA BACKTEST CT7 - doc duoc ${matches.length}/${tried} tran`, ...notes, "", learned, "", lessons, "", report(rows)].join("\n"), process.exitCode ? 1 : 0);
}
await main().catch((x) => finish(`CT7 THAT BAI: ${x instanceof Error ? x.stack : x}`, 1));
