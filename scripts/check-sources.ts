// Kiem tra nguon du lieu mien phi NGOAI database (khong ghi gi). Chay tu Actions (kiem-tra-nguon) de xem tren may chu that.
// Tat ca cong chay SONG SONG; cong nao loi chi bao dong cua cong do, khong keo cac cong khac.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { LiveScore } from "../src/providers/liveScore.ts";
import { EspnOdds } from "../src/providers/espnOdds.ts";
import { matchEvents } from "../src/providers/freeSources.ts";
import { BONGDAINFO_URL, BongdaInfo, ODDS_PAGE_PATHS, parseBongdaInfoHtml, parseBongdaMatchPage } from "../src/providers/bongdaInfo.ts";
import { loadFeedEvents, probeBfFeeds } from "../src/providers/bongdaFeed.ts";
import { SportApi } from "../src/providers/sportApi.ts";
import { seasonStartYearUtc } from "../src/time.ts";
import type { LeagueCode, NormFixture } from "../src/providers/types.ts";

const e = process.env;
const now = new Date(), season = seasonStartYearUtc(now);
const days = [now.toISOString().slice(0, 10), new Date(now.getTime() + 86400000).toISOString().slice(0, 10)];
const leagues: LeagueCode[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "C1", "C2", "C3"];
const ls = new LiveScore(), espn = new EspnOdds();
const upcoming: NormFixture[] = [], allFx: NormFixture[] = [];
const msg = (err: unknown) => (err instanceof Error ? err.message : String(err));

// 1) Lich + keo: moi (giai, ngay) mot tac vu, tat ca chay cung luc (LiveScore va ESPN trong tac vu cung song song)
async function oneLeagueDay(day: string, lg: LeagueCode): Promise<string> {
  const [fx, ev] = await Promise.allSettled([ls.fixturesOnDate(lg, season, day), espn.eventsOnUtcDate(lg, day)]);
  const f = fx.status === "fulfilled" ? fx.value : [], v = ev.status === "fulfilled" ? ev.value : [];
  allFx.push(...f);
  for (const x of f) if (x.status === "NS" && new Date(x.kickoffUtc).getTime() > now.getTime()) upcoming.push(x);
  const m = matchEvents(f, v), books = [...m.values()].filter((x) => x.books.length).length;
  const ah = [...m.values()].filter((x) => x.books.some((b) => b.ah.length)).length;
  return `${day} ${lg}: LiveScore ${fx.status === "fulfilled" ? f.length : "LOI " + msg((fx as PromiseRejectedResult).reason)} | ESPN ${ev.status === "fulfilled" ? v.length : "LOI " + msg((ev as PromiseRejectedResult).reason)} | ghep ${m.size} | co keo ${books} (co chap ${ah})`;
}
const tasks = days.flatMap((d) => leagues.map((lg) => oneLeagueDay(d, lg)));

/** Luu HTML tho vao debug/ (workflow commit lai) de doi chieu bo doc voi trang that. Chi chay khi SAVE_DEBUG=1. */
function saveDebug(name: string, body: string): void {
  if (process.env.SAVE_DEBUG !== "1") return;
  const f = `debug/${name}`; mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body);
}


/** Trang BongdaInfo nap so lieu bang JS tu may chu khac: luu cac file JS cua chinh trang (khong lay thu vien chung) vao debug/js/ de doc cach nap tran + keo. */
async function saveScripts(html: string, base: string, H: Record<string, string>, tag: string): Promise<string[]> {
  const out: string[] = [];
  const srcs = [...new Set([...html.matchAll(/<script[^>]*\bsrc=[\"']([^\"']+)[\"']/gi)].map((m) => m[1]))]
    .map((u) => { try { return new URL(u, base).href; } catch { return ""; } })
    .filter((u) => /bongdainfox\.tv|api-score\.com|sportflowlivez\.com/i.test(u) && !/cdn-cgi|email-decode/i.test(u)).slice(0, 25);
  out.push(`   JS cua trang ${tag}: ${srcs.length} file`);
  await Promise.all(srcs.map(async (u) => {
    try {
      const r = await fetch(u, { headers: { ...H, Accept: "*/*" } });
      const t = (await r.text()).slice(0, 600000);
      const name = new URL(u).pathname.split("/").filter(Boolean).join("_") || "index.js";
      saveDebug(`js/${tag}-${name}`.replace(/[^\w.\-\/]/g, "_"), t);
      out.push(`      ${u} -> HTTP ${r.status}, ${t.length} bytes`);
    } catch (x) { out.push(`      ${u} -> LOI ${msg(x)}`); }
  }));
  return out;
}

// 2) BongdaInfo: (a) danh sach 1X2 + doi chieu gio voi LiveScore, (b) trang chi tiet SBOBET (chap, tai/xiu) cua tran dau tien ghep duoc
async function bongdaInfo(): Promise<string> {
  await Promise.allSettled(tasks);   // can danh sach tran LiveScore (allFx) de doi chieu
  const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml", "Accept-Language": "vi-VN,vi;q=0.9" };
  const r = await fetch(BONGDAINFO_URL, { headers: H });
  const html = await r.text();
  saveDebug("bongdainfo-list.html", html);
  const lines = [`BongdaInfo ty-le-chau-au: HTTP ${r.status}, ${html.length} bytes, ${(html.match(/name=['"]oddsData['"]/g) ?? []).length} o oddsData; ${allFx.length} tran LiveScore cua 8 giai de doi chieu`];
  lines.push(`   (a) recordcount trong trang: ${/recordcount\s*=\s*(\d+)/.exec(html)?.[1] ?? "(khong thay)"}; dong tran trong HTML tho: ${(html.match(/<tr[^>]*id=['\"]tr_\d+['\"]/g) ?? []).length}`);
  { const ls2 = /leagueStr\s*=\s*"([^"]*)"/.exec(html)?.[1] ?? ""; const cups = ls2.split(";").filter((x) => /champion|europa|conference|uefa|\bC[123]\b|cup/i.test(x)); lines.push(`   (a) giai kieu cup trong bo loc (id,nhan,ten): ${cups.join(" ; ") || "(khong thay)"}`); }
  lines.push(...await saveScripts(html, BONGDAINFO_URL, H, "list"));
  let sample: { id: string } | null = null;
  for (const off of [0, 7]) {
    const ev = parseBongdaInfoHtml(html, off), m = matchEvents(allFx, ev);
    lines.push(`   (a) showtime = UTC+${off}: doc ${ev.length} tran, GHEP DUOC ${m.size}/${allFx.length} tran LiveScore` + (m.size ? ` (vd ${[...m.keys()].slice(0, 2).map((k) => { const f = allFx.find((x) => x.providerFixtureId === k)!; return `${f.homeName}-${f.awayName}`; }).join("; ")})` : ""));
    if (off === 0 && m.size) sample = [...m.values()][0];
  }
  {
    const hrefs = [...new Set([...html.matchAll(/href=['"]([^'"#]*(?:ty-le|odds?|lich|ket-qua|date|ngay)[^'"]*)['"]/gi)].map((m) => m[1]))].slice(0, 14);
    lines.push(`   (a) so dong tran trong trang: ${(html.match(/<tr[^>]*id=['"]tr_\d+['"]/g) ?? []).length}; link loc/ngay: ${hrefs.join(" , ") || "(khong thay)"}`);
  }
  try {   // Kenh feed that: ghep voi LiveScore + thong ke ten giai cua cac tran co keo
    const fe = await loadFeedEvents(fetch, new URL(BONGDAINFO_URL).origin, 0);
    const m = matchEvents(allFx, fe);
    lines.push(`   (feed) ${fe.length} tran co keo (kickoff ${fe.map((e) => e.kickoffUtc).sort()[0] ?? "?"} .. ${fe.map((e) => e.kickoffUtc).sort().at(-1) ?? "?"}); GHEP DUOC ${m.size}/${allFx.length} tran LiveScore`);
    for (const [k, ev] of [...m.entries()].slice(0, 4)) { const f = allFx.find((x) => x.providerFixtureId === k)!; lines.push(`   (feed) ghep ${f.homeName}-${f.awayName} <-> ${ev.homeName}-${ev.awayName} [${ev.leagueId}:${ev.leagueLabel}] ${JSON.stringify(ev.books[0])}`); }
    const byLg = new Map<string, number>(); for (const e of fe) byLg.set(`${e.leagueId}:${e.leagueLabel}`, (byLg.get(`${e.leagueId}:${e.leagueLabel}`) ?? 0) + 1);
    lines.push(`   (feed) giai cua cac tran co keo: ${[...byLg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `${k} x${n}`).join(" ; ")}`);
    lines.push(`   (feed) tran co keo (10 dau): ${fe.slice(0, 10).map((e) => `${e.homeName}-${e.awayName} ${e.kickoffUtc.slice(5, 16)}`).join(" ; ")}`);
  } catch (x) { lines.push(`   (feed) LOI ${msg(x)}`); }
  sample ??= parseBongdaInfoHtml(html, 0)[0] ?? null;
  if (!sample) return lines.join("\n") + "\n   (b) khong co tran de thu trang chi tiet";
  const feed = new BongdaInfo(fetch);
  const id = sample.id.replace("bdi:", "");
  for (const p of ODDS_PAGE_PATHS) {
    const url = `https://bongdainfox.tv/match/${p}-${id}/`;
    const rr = await fetch(url, { headers: H });
    const t = await rr.text();
    const b = rr.ok ? parseBongdaMatchPage(t) : null;
    lines.push(`   (b) ${url} -> HTTP ${rr.status}, ${t.length} bytes, ${b ? `DOC DUOC: chap ${JSON.stringify(b.ah[0] ?? null)} | tai/xiu ${JSON.stringify(b.ou[0] ?? null)} | 1X2 ${JSON.stringify(b.x12 ?? null)}` : "chua doc duoc"}`);
    if (rr.ok) { saveDebug("bongdainfo-odd.html", t); lines.push(...await saveScripts(t, url, H, "odd")); }
    if (rr.ok && !b) {
      const flat = (x: string): string => x.replace(/\s+/g, " ");
      const n = (re: RegExp): number => (t.match(re) ?? []).length;
      lines.push(`      so lan: 'HDP'=${n(/HDP/g)} 'SBOBET'=${n(/sbobet/gi)} '<table'=${n(/<table/gi)} 'data-o'=${n(/data-o=/g)} 'oddsData'=${n(/oddsData/g)} 'changePL'=${n(/changePL/g)}`);
      const urls = [...new Set([...t.matchAll(/["'](\/[^"'\s<>]*(?:odd|ajax|api|handicap|json|data|match)[^"'\s<>]*)["']/gi)].map((m) => m[1]))].slice(0, 14);
      lines.push(`      duong dan co the la nguon so lieu: ${urls.join(" , ") || "(khong thay)"}`);
      const i = t.search(/sbobet/i);
      lines.push(`      QUANH 'SBOBET': ${i < 0 ? "(khong thay)" : flat(t.slice(Math.max(0, i - 100), i + 1100))}`);
    }
    if (b) break;
  }
  void feed;
  return lines.join("\n");
}


// 2b) Tim ten that cua C1/C2/C3 tren BongdaInfo: doc bo loc giai (leagueStr) cua cac ngay co cup (mac dinh 9-11/12/2026, doi bang CUP_DAYS=YYYY-MM-DD,...)
async function cupDays(): Promise<string> {
  const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml", "Accept-Language": "vi-VN,vi;q=0.9" };
  const dates = (process.env.CUP_DAYS ?? "2026-12-09,2026-12-10,2026-12-11").split(",").map((x) => x.trim()).filter(Boolean);
  const wide = /champion|europa|conference|uefa|chau au|châu âu|\bC[123]\b|\bUCL\b|\bUEL\b|\bUECL\b|c[uú]p|cup|league/i;
  const out: string[] = [];
  for (const d of dates) {
    try {
      const r = await fetch(`${BONGDAINFO_URL}?matchdate=${d}`, { headers: H });
      const html = await r.text();
      const ls = /leagueStr\s*=\s*"([^"]*)"/.exec(html)?.[1] ?? "";
      const all = ls.split(";").filter(Boolean);
      const hit = all.filter((x) => wide.test(x));
      const rows = parseBongdaInfoHtml(html, 0).map((x) => `${x.leagueId ?? "?"}:${x.leagueLabel ?? "?"}`);
      out.push(`[cup ${d}] HTTP ${r.status}, ${html.length} bytes, ${all.length} giai trong bo loc, recordcount ${/recordcount\s*=\s*(\d+)/.exec(html)?.[1] ?? "?"}, dong tran doc duoc ${rows.length}`);
      out.push(`   giai nghi la cup/Champions/Europa/Conference (id,nhan,ten,,co): ${hit.join(" ; ") || "(khong thay)"}`);
      if (rows.length) out.push(`   nhan giai cua cac dong tran doc duoc: ${[...new Set(rows)].join(" ; ")}`);
      saveDebug(`leagues-${d}.txt`, all.join("\n"));
    } catch (x) { out.push(`[cup ${d}] LOI ${msg(x)}`); }
  }
  return out.join("\n");
}

// 3) SportAPI: lich + H2H
async function sportApi(): Promise<string> {
  if (!e.SPORTAPI_KEY) return "SportAPI: bo qua (chua co SPORTAPI_KEY)";
  const sp = new SportApi(e.SPORTAPI_KEY);
  const fx = await sp.fixturesOnDate("EPL", season, days[0]);
  let h = "";
  if (fx[0]) { const ids = (await sp.teamIdsFor([fx[0].providerFixtureId])).get(fx[0].providerFixtureId)!; const items = await sp.headToHead(ids.home, ids.away, 5); h = ` | H2H ${fx[0].homeName}-${fx[0].awayName}: ${items.length} tran ${JSON.stringify(items.slice(0, 2))}`; }
  const out = [`SportAPI: ${fx.length} tran EPL ngay ${days[0]}${h} | han muc ${JSON.stringify(sp.quota())}`];
  // Chan doan H2H: voi moi tran trong ngay (5 giai VDQG), in so tran THO SportAPI tra ve, so tran da ket thuc, khoang ngay, danh sach
  out.push(`(h2h) chan doan H2H tho cua SportAPI cho cac tran ngay ${days[0]}:`);
  for (const lg of ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"] as LeagueCode[]) {
    let list: NormFixture[] = [];
    try { list = await sp.fixturesOnDate(lg, season, days[0]); } catch (x) { out.push(`(h2h) ${lg}: LOI lich ${msg(x)}`); continue; }
    for (const f of list.slice(0, 3)) {
      try {
        const ids = (await sp.teamIdsFor([f.providerFixtureId])).get(f.providerFixtureId)!;
        const raw = await sp.headToHeadRaw(ids.home, ids.away);
        const ft = raw.filter((r) => /^(ft|finished|ended|aet|pen)/i.test(String(r.status)) || (r.home_score !== null && r.away_score !== null));
        const dates = raw.map((r) => String(r.date).slice(0, 10)).sort();
        out.push(`(h2h) ${f.homeName}-${f.awayName} (ma ${ids.home}/${ids.away}): tho ${raw.length} tran, co ti so ${ft.length}, tu ${dates[0] ?? "?"} den ${dates.at(-1) ?? "?"}; trang thai: ${[...new Set(raw.map((r) => r.status))].join(",") || "-"}`);
        for (const r of raw.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8)) out.push(`(h2h)    ${String(r.date).slice(0, 10)} ${r.home_team} ${r.home_score ?? "?"}-${r.away_score ?? "?"} ${r.away_team} [${r.status}${r.league_name ? ", " + r.league_name : ""}]`);
      } catch (x) { out.push(`(h2h) ${f.homeName}-${f.awayName}: LOI ${msg(x)}`); }
    }
  }
  out.push(`(h2h) han muc sau chan doan ${JSON.stringify(sp.quota())}`);
  return out.join("\n");
}

// 3b) Tim endpoint H2H cua LiveScore (trang livescore.com co tab H2H day du 5 tran). Thu vai duong dan ung vien cho cac tran hom nay; cai nao tra 200 thi luu vao debug/ de doc cau truc.
async function liveScoreH2h(): Promise<string> {
  await Promise.allSettled(tasks);
  const seen = new Set<string>(), pick = allFx.filter((f) => !seen.has(f.providerFixtureId) && !!seen.add(f.providerFixtureId)).slice(0, 3);
  const out = [`(ls-h2h) thu endpoint H2H LiveScore cho ${pick.length} tran: ${pick.map((f) => `${f.homeName}-${f.awayName} [${f.providerFixtureId}]`).join(" ; ")}`];
  const cands = ["h2h/soccer", "head-2-head/soccer", "head-to-head/soccer", "headtohead/soccer", "h2h", "scoreboard/soccer", "incidents/soccer"];
  for (const f of pick) {
    for (const c of cands) {
      const path = `/${c}/${f.providerFixtureId}?locale=en`;
      try {
        const r = await ls.probe(path);
        let keys = "", n = "";
        try { const j = JSON.parse(r.text) as Record<string, unknown>; keys = Object.keys(j).slice(0, 12).join(","); n = /h2h|head/i.test(r.text) ? " [co chu h2h/head trong noi dung]" : ""; saveDebug(`ls-${c.replace(/\//g, "_")}-${f.providerFixtureId}.json`, r.text); } catch { keys = r.text.slice(0, 80).replace(/\s+/g, " "); }
        out.push(`(ls-h2h) ${path} -> HTTP ${r.status}, ${r.text.length} bytes${r.status === 200 ? `, khoa: ${keys}${n}` : ""}`);
      } catch (x) { out.push(`(ls-h2h) ${path} -> LOI ${msg(x)}`); }
    }
  }
  for (const f of pick) {
    try { const got = await ls.headToHead(f, 5); out.push(`(ls-h2h) KET QUA CUOI ${f.homeName}-${f.awayName}: ${got === null ? "khong co duong dan nao dung" : `${got.length}/5 tran ${JSON.stringify(got.slice(0, 2))}`}`); }
    catch (x) { out.push(`(ls-h2h) KET QUA CUOI ${f.homeName}-${f.awayName}: LOI ${msg(x)}`); }
  }
  return out.join("\n");
}

// 3c) Lich ngay tho cua LiveScore: luu vao debug/ va in ten that cua cac giai cup de doi chieu.
async function liveScoreDay(): Promise<string> {
  const out: string[] = [];
  for (const offset of [0, 1]) {
    const d = new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10).replace(/-/g, "");
    const r = await ls.probe(`/date/soccer/${d}/7?countryCode=VN&locale=en&MCC=INT`);
    saveDebug(`ls-date-${d}.json`, r.text);
    try {
      const stages = (JSON.parse(r.text) as { Stages?: { Snm?: string; Cnm?: string; CompN?: string; Events?: unknown[] }[] }).Stages ?? [];
      const cups = stages.filter((s) => /champions|europa|conference/i.test(`${s.Snm} ${s.Cnm} ${s.CompN}`));
      out.push(`(ls-ngay ${d}) HTTP ${r.status}, ${stages.length} giai; cup: ${cups.map((s) => `[Snm=${s.Snm} | Cnm=${s.Cnm} | CompN=${s.CompN ?? "-"} | ${s.Events?.length ?? 0} tran]`).join(" ") || "(khong thay)"}`);
    } catch { out.push(`(ls-ngay ${d}) HTTP ${r.status}, khong doc duoc JSON (co the bi cat, xem debug/)`); }
  }
  return out.join("\n");
}
console.log(await liveScoreDay().catch((x) => "(ls-ngay) LOI: " + msg(x)));

// 3d) Trang H2H cua livescore.com (API khong co H2H): luu JSON nhung trong trang de viet bo doc dung cau truc.
async function liveScoreH2hPage(): Promise<string> {
  const url = "https://www.livescore.com/en/football/europe/conference-league/ajax-vs-getafe/1883614/h2h/";
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
  const html = await r.text();
  const data = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  saveDebug(data ? "ls-h2h-page.json" : "ls-h2h-page.html", (data ?? html).slice(0, 2000000));
  return `(ls-h2h-trang) HTTP ${r.status}, ${html.length} ky tu, ${data ? "da luu debug/ls-h2h-page.json" : "khong co __NEXT_DATA__, da luu debug/ls-h2h-page.html"}`;
}
console.log(await liveScoreH2hPage().catch((x) => "(ls-h2h-trang) LOI: " + msg(x)));

const [rows, bdi, cupd, spi, lsh] = await Promise.all([Promise.allSettled(tasks), bongdaInfo().catch((x) => "BongdaInfo LOI: " + msg(x)), probeBfFeeds(fetch, saveDebug).catch((x) => "kenh du lieu LOI: " + msg(x)), sportApi().catch((x) => "SportAPI LOI: " + msg(x)), liveScoreH2h().catch((x) => "(ls-h2h) LOI: " + msg(x))]);
for (const r of rows) console.log(r.status === "fulfilled" ? r.value : "LOI: " + msg(r.reason));
console.log(bdi); console.log(cupd); console.log(spi); console.log(lsh);

// 4) Doi hinh truoc tran: LiveScore va ESPN hoi cung luc, bao tung cong
upcoming.sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
const pick = upcoming.slice(0, 8);
console.log(`--- Doi hinh truoc tran cua ${pick.length} tran chua da sap nhat (moi cong bao rieng)`);
const lines = await Promise.all(pick.map(async (f) => {
  const mins = Math.round((new Date(f.kickoffUtc).getTime() - now.getTime()) / 60000);
  const ev = matchEvents([f], await espn.eventsOnUtcDate(f.leagueCode, f.kickoffUtc.slice(0, 10)).catch(() => [])).get(f.providerFixtureId);
  const [a, b] = await Promise.allSettled([ls.fixtureDetails([f.providerFixtureId], { lineupsOnly: true }), ev ? espn.lineupFor(f.leagueCode, ev.id, f.homeName, f.awayName) : Promise.resolve(null)]);
  const la = a.status === "fulfilled" ? a.value[0]?.lineups : null, lb = b.status === "fulfilled" ? b.value : null;
  const tag = (ok: boolean, st: PromiseSettledResult<unknown>) => (ok ? "DU 11" : st.status === "rejected" ? "LOI " + msg(st.reason) : "chua co");
  return `${f.homeName} - ${f.awayName} (con ${mins} phut): LiveScore ${tag(!!la, a)} | ESPN ${tag(!!lb, b)}${la ? ` | ${la.home.formation ?? "?"} / ${la.away.formation ?? "?"} vd ${la.home.starters[0].name} #${la.home.starters[0].number}` : ""}`;
}));
for (const l of lines) console.log(l);
console.log("Luot goi: LiveScore", ls.quota().used, "| ESPN", espn.used);
