// Doc kenh du lieu that cua BongdaInfo (thay vi HTML chi co 3 dong): /gf/data/bf_vn_nt.js (tran + giai) va runOddsData_<nha cai>.txt (keo).
// Cau truc suy ra tu soccer.js cua trang: A[i]=tran ([0]=id,[1]=chi so giai trong B,[4]=nha,[5]=khach,[6]=gio "nam,thang(0-11),ngay,gio,phut,giay",[8]=trang thai), B[i]=giai ([0]=id giai,[1]=nhan,[2]=ten,[7]=phu),
// C[i]=quoc gia. runOddsData: "id!hang1!hang2...$id!..." — hang 1=chap, 2=1X2, 3=tai/xiu (sau do la hiep 1); moi hang [dau0,muc0,cuoi0 | dau1,muc1,cuoi1 | ...] (3 so dau = keo dau, 3 so tiep = keo hien tai).
import vm from "node:vm";

export interface BfLeague { index: number; id: string; label: string; name: string; raw: string[] }
export interface BfMatch { id: string; leagueIndex: number; home: string; away: string; time: string; state: string }
export interface BfFeed { matchcount: number; leagues: BfLeague[]; matches: BfMatch[]; err?: string }

const s = (x: unknown): string => (x == null ? "" : String(x));

/** Chay file bf_*.js trong vm roi doc A/B. Tra null neu khong co A va B. */
export function evalBfFeed(js: string): BfFeed | null {
  const ctx: Record<string, unknown> = { Array, Object, String, Number, Date, Math, parseInt, parseFloat, console: { log() {} } };
  vm.createContext(ctx);
  let err = "";
  try { vm.runInContext(js, ctx, { timeout: 3000 }); } catch (x) { err = x instanceof Error ? x.message : String(x); }   // file co the goi ham cua trang sau khi gan A/B: van doc phan da gan
  let r: { A: unknown[][] | null; B: unknown[][] | null; mc: number | null } | undefined;
  try { vm.runInContext("this.__r={A:typeof A!=='undefined'?A:null,B:typeof B!=='undefined'?B:null,mc:typeof matchcount!=='undefined'?matchcount:null};", ctx); r = ctx.__r as typeof r; } catch { return null; }
  if (!r || (!r.A && !r.B)) return null;
  const leagues: BfLeague[] = [];
  (r.B ?? []).forEach((b, i) => { if (Array.isArray(b)) leagues.push({ index: i, id: s(b[0]), label: s(b[1]), name: s(b[2]), raw: b.map(s) }); });
  const matches: BfMatch[] = [];
  (r.A ?? []).forEach((a) => { if (Array.isArray(a)) matches.push({ id: s(a[0]), leagueIndex: Number(a[1]), home: s(a[4]).replace(/<[^>]*>/g, ""), away: s(a[5]).replace(/<[^>]*>/g, ""), time: s(a[6]), state: s(a[8]) }); });
  return { matchcount: Number(r.mc ?? matches.length), leagues, matches, ...(err ? { err } : {}) };
}

export type OddsRow = { first: [number, number, number]; live: [number, number, number] } | null;
export interface RunOdds { ah: OddsRow; x12: OddsRow; ou: OddsRow }

const num = (x: string | undefined): number => (x === undefined || x === "" ? NaN : Number(x));
function oddsRow(row: string | undefined): OddsRow {
  if (!row) return null;
  const p = row.split(",");
  const first: [number, number, number] = [num(p[0]), num(p[1]), num(p[2])], live: [number, number, number] = [num(p[3]), num(p[4]), num(p[5])];
  return first.every(Number.isNaN) && live.every(Number.isNaN) ? null : { first, live };
}
/** runOddsData_<id>.txt -> Map<idTran, {ah,x12,ou}> (chi ca tran, khong gom hiep 1). */
export function parseRunOddsData(txt: string): Map<string, RunOdds> {
  const out = new Map<string, RunOdds>();
  for (const rec of txt.split("$")) {
    const t = rec.split("!");
    if (!t[0]?.trim()) continue;
    out.set(t[0].trim(), { ah: oddsRow(t[1]), x12: oddsRow(t[2]), ou: oddsRow(t[3]) });
  }
  return out;
}

const CUP = /champion|europa|conference|uefa|\bC[123]\b|\bUCL\b|\bUEL\b|\bUECL\b|ch[aâ]u [aâ]u|c[uú]p/i;

/** Thu tat ca kenh va in ra de doi chieu; saveDebug luu file tho. */
export async function probeBfFeeds(fetchImpl: typeof fetch, save: (name: string, body: string) => void, company = "31"): Promise<string> {
  const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", "Accept": "*/*", "Referer": "https://bongdainfox.tv/", "Origin": "https://bongdainfox.tv" };
  const out: string[] = [];
  const get = async (url: string): Promise<{ status: number; text: string } | string> => {
    try { const r = await fetchImpl(url, { headers: H }); return { status: r.status, text: await r.text() }; } catch (x) { return `LOI ${x instanceof Error ? x.message : String(x)}`; }
  };
  const v = Math.floor(Date.now() / 10000);
  let firstId = "";
  let liveIds: string[] = [];
  for (const [tag, path] of [["live-time", "bf_vn_nt.js"], ["live-league", "bf_vn1_nt.js"]] as const) {
    const url = `https://bongdainfox.tv/gf/data/${path}?v=${v}`;
    const r = await get(url);
    if (typeof r === "string") { out.push(`[feed ${tag}] ${url} -> ${r}`); continue; }
    save(`feed-${tag}.js`, r.text.slice(0, 900000));
    const f = r.status === 200 ? evalBfFeed(r.text) : null;
    out.push(`[feed ${tag}] ${url} -> HTTP ${r.status}, ${r.text.length} bytes${f ? `, ${f.matches.length} tran/${f.matchcount}, ${f.leagues.length} giai${f.err ? ` (file bao loi khi chay: ${f.err})` : ""}` : r.status === 200 ? ", KHONG doc duoc A/B" : ""}`);
    if (!f) { if (r.status === 200) out.push(`   dau file: ${r.text.slice(0, 300).replace(/\s+/g, " ")}`); continue; }
    if (f.matches[0]) { out.push(`   tran dau: ${JSON.stringify(f.matches[0])}; gio cuoi: ${f.matches[f.matches.length - 1]?.time}`); if (tag === "live-time") { firstId = f.matches[0].id; liveIds = f.matches.map((m) => m.id); } }
    if (f.leagues[0]) out.push(`   giai dau (tat ca cot): ${f.leagues[0].raw.join(" | ")}`);
    const per = new Map<number, number>(); for (const m of f.matches) per.set(m.leagueIndex, (per.get(m.leagueIndex) ?? 0) + 1);
    const cups = f.leagues.filter((l) => CUP.test(l.raw.join(" ")));
    out.push(`   giai kieu cup/Champions/Europa/Conference (id | nhan | ten | so tran): ${cups.map((l) => `${l.id} | ${l.label} | ${l.name} | ${per.get(l.index) ?? 0}`).join(" ;; ") || "(khong thay)"}`);
    for (const l of cups.filter((l) => (per.get(l.index) ?? 0) > 0).slice(0, 6)) out.push(`      ${l.name}: ${f.matches.filter((m) => m.leagueIndex === l.index).slice(0, 4).map((m) => `${m.home}-${m.away} (${m.time}, id ${m.id})`).join("; ")}`);
  }
  for (const [tag, url] of [["goal@bongdainfox", `https://bongdainfox.tv/gf/data/odds/en/goal${company}.xml?${v}`], ["goal@data1", `https://data1.sportflowlivez.com/gf/data/odds/en/goal${company}.xml?${v}`], ["ch_goal", `https://data1.sportflowlivez.com/gf/data/odds/en/ch_goal${company}.xml?${v}`], ["runOddsData", `https://data1.sportflowlivez.com/gf/data/odds/en/runOddsData_${company}.txt`]] as const) {
    const r = await get(url);
    if (typeof r === "string") { out.push(`[keo ${tag}] ${url} -> ${r}`); continue; }
    save(`feed-odds-${tag}.txt`, r.text.slice(0, 600000));
    out.push(`[keo ${tag}] HTTP ${r.status}, ${r.text.length} bytes; dau: ${r.text.slice(0, 260).replace(/\s+/g, " ")}`);
    if (tag === "runOddsData" && r.status === 200) {
      const m = parseRunOddsData(r.text);
      const pick = (firstId && m.get(firstId) ? firstId : [...m.keys()][0]) ?? "";
      out.push(`   ${m.size} tran co keo; ${liveIds.filter((id) => m.has(id)).length}/${liveIds.length} tran trong feed co keo; vi du ${pick}: ${JSON.stringify(m.get(pick) ?? null)}`);
      const withOdds = liveIds.find((id) => m.get(id)?.ah); if (withOdds) out.push(`   tran trong feed co keo chap dau tien: ${withOdds} ${JSON.stringify(m.get(withOdds))}`);
    }
  }
  return out.join("\n");
}
