// Soi trang LiveScore: ten trong tai tim duoc + moi duong dan JSON co khoa referee/official. Chi doc, khong ghi.
// Khong can tham so: thieu LIVESCORE_PAGE_URL thi tu chon toi da 3 tran DA DA XONG (FT) trong 7 ngay qua (trang tran chua da thuong chua co khoi trong tai).
// Log 18/12/2026: 3 tran CHUA da -> trang lineups chi co nhan "Referee" trong tu dien ngon ngu, khong co ten. Nen can tran da xong de thay cho that.
import { parseRefereeFromHtml } from "../src/providers/refereePage.ts";
import { LS_BASE, LiveScore, lineupsPageUrl } from "../src/providers/liveScore.ts";
import { seasonStartYearUtc } from "../src/time.ts";
import type { LeagueCode } from "../src/providers/types.ts";

const MAX_PAGES = 3;
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pageProps = (html: string): unknown => { try { return JSON.parse(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "null")?.props?.pageProps ?? null; } catch { return null; } };

/** Moi duong dan co khoa giong referee/official/umpire (bo tu dien ngon ngu, chi la nhan chu). */
function paths(root: unknown, skip: RegExp): { path: string; value: string }[] {
  const out: { path: string; value: string }[] = [];
  const go = (n: unknown, p: string, d: number) => {
    if (!n || typeof n !== "object" || d > 14 || out.length >= 40) return;
    for (const [k, v] of Object.entries(n as Record<string, unknown>)) {
      const q = Array.isArray(n) ? `${p}[${k}]` : `${p}.${k}`;
      if (skip.test(q)) continue;
      if (/referee|official|umpire|^refs?$|^rf/i.test(k)) out.push({ path: q, value: JSON.stringify(v).slice(0, 140) });
      go(v, q, d + 1);
    }
  };
  go(root, "$", 0);
  return out;
}

type Pick = { page: string; id: string; label: string };
async function pick(): Promise<Pick[]> {
  const given = process.env.LIVESCORE_PAGE_URL?.trim();
  if (given) {
    const u = given.replace(/\/h2h\/?$/, "/lineups/");
    return [{ page: u, id: /\/(\d+)\/(?:lineups|h2h)?\/?$/.exec(u)?.[1] ?? "", label: u }];
  }
  console.log("Khong co LIVESCORE_PAGE_URL -> tu chon tran da xong trong 7 ngay qua.");
  const ls = new LiveScore(), season = seasonStartYearUtc(new Date());
  const out: Pick[] = [];
  for (let d = -1; d >= -7 && out.length < MAX_PAGES; d--) {
    const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    for (const lg of ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"] as LeagueCode[]) {
      if (out.length >= MAX_PAGES) break;
      try {
        const fx = (await ls.fixturesOnDate(lg, season, date)).find((f) => f.status === "FT");
        if (fx) { out.push({ page: lineupsPageUrl(fx), id: fx.providerFixtureId, label: `${lg} ${date} ${fx.homeName} vs ${fx.awayName}` }); }
      } catch (e) { console.log(`  ${date}: ${e instanceof Error ? e.message : e}`); break; }
    }
  }
  return out;
}

const picks = await pick();
if (!picks.length) { console.error("Khong chon duoc tran da xong nao (xem log tren). Dat LIVESCORE_PAGE_URL bang tay."); process.exit(1); }

let ok = 0;
for (const p of picks) {
  console.log(`\n=== ${p.label}\n${p.page}`);
  try {
    const r = await fetch(p.page, { headers: { "user-agent": UA, accept: "text/html", "accept-language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20000) });
    console.log("HTTP", r.status);
    if (!r.ok) continue;
    ok++;
    const html = await r.text(), props = pageProps(html) as Record<string, unknown> | null;
    console.log("Trong tai (parser dang dung):", parseRefereeFromHtml(html));
    const ev = (props as { initialEventData?: { event?: Record<string, unknown> } } | null)?.initialEventData?.event;
    console.log("Khoa cap 1 cua event:", ev ? Object.keys(ev).join(",") : "(khong co initialEventData.event)");
    console.log("Khoa cap 1 cua pageProps:", props ? Object.keys(props).join(",") : "(khong co)");
    console.log("Duong dan referee/official trong pageProps (bo tu dien):", JSON.stringify(paths(props, /pageLocaleDictionaries/), null, 1));
    const i = html.search(/Referee/i);
    console.log("Chu 'Referee' trong HTML hien thi (ngoai script):", html.replace(/<script[\s\S]*?<\/script>/gi, " ").search(/Referee/i) >= 0 ? "CO" : "KHONG", "| vi tri dau tien trong HTML:", i);
  } catch (e) { console.log("LOI:", e instanceof Error ? e.message : e); }
  // API doi hinh/scoreboard cua chinh app LiveScore: co the co ten trong tai o day
  if (p.id) for (const ep of [`lineups/soccer/${p.id}`, `scoreboard/soccer/${p.id}`]) {
    await sleep(800);
    try {
      const r = await fetch(`${LS_BASE}/${ep}?locale=en`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(20000) });
      console.log(`API ${ep}: HTTP ${r.status}`);
      if (r.ok) { const j = await r.json(); console.log(`  khoa cap 1: ${Object.keys(j ?? {}).join(",")}`); console.log("  referee/official:", JSON.stringify(paths(j, /^$/), null, 1)); }
    } catch (e) { console.log(`API ${ep}: LOI ${e instanceof Error ? e.message : e}`); }
  }
  await sleep(1500);
}
if (!ok) process.exit(1);
