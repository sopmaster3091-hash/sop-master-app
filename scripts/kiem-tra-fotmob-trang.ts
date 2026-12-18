// Soi cac TRANG CONG KHAI cua FotMob (khong goi /api): tai duoc khong, doc duoc danh sach tran / xG / trong tai khong. Chi doc, khong ghi.
// Sau khi doc trang giai, tu chon 2 tran DA XONG moi nhat (co pageUrl) va soi trang tran do: xG, tap `situation` that, ten trong tai.
// Tham so tuy chon FOTMOB_URLS (cach nhau dau cach). Tran Lazio vs Frosinone (19/12/2026) chua da nen chua co xG.
import { parseFotmobLeague } from "../src/pipeline/xgMatches.ts";
import { FOTMOB_PAGE_HEADERS, fotmobPageProps, parseFotmobMatchCards, parseFotmobMatchXgDetails } from "./step1-fetch-raw-xg-fotmob.ts";

const DEFAULT = [
  "https://www.fotmob.com/vi/matches/lazio-vs-frosinone/2t636u#5749794",
  "https://www.fotmob.com/vi/teams/8543/overview/lazio",
  "https://www.fotmob.com/leagues/55/overview/serie-a",
];
const urls = process.env.FOTMOB_URLS?.trim() ? process.env.FOTMOB_URLS.trim().split(/\s+/) : DEFAULT;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Moi duong dan co khoa giong referee (FotMob: content.matchFacts.infoBox.Referee = { text, country... }). */
function refereePaths(root: unknown): { path: string; value: string }[] {
  const out: { path: string; value: string }[] = [];
  const go = (n: unknown, p: string, d: number) => {
    if (!n || typeof n !== "object" || d > 12 || out.length >= 12) return;
    for (const [k, v] of Object.entries(n as Record<string, unknown>)) {
      const q = Array.isArray(n) ? `${p}[${k}]` : `${p}.${k}`;
      if (/referee/i.test(k)) out.push({ path: q, value: JSON.stringify(v).slice(0, 160) });
      go(v, q, d + 1);
    }
  };
  go(root, "$", 0);
  return out;
}

async function load(url: string): Promise<any | null> {
  const r = await fetch(url.split("#")[0], { headers: FOTMOB_PAGE_HEADERS, redirect: "follow", signal: AbortSignal.timeout(20000) });
  console.log("HTTP", r.status, "| url cuoi:", r.url);
  if (!r.ok) { console.log("  server:", r.headers.get("server") ?? "-", "| cf-ray:", r.headers.get("cf-ray") ?? "-"); return null; }
  const props = fotmobPageProps(await r.text());
  if (!props) console.log("Khong co __NEXT_DATA__ (trang thuan HTML hoac bi chan).");
  return props;
}

function reportMatch(props: any) {
  console.log("content khoa cap 1:", Object.keys(props?.content ?? {}).join(",") || "(khong co)");
  const shots: { situation?: string; expectedGoals?: number }[] = props?.content?.shotmap?.shots ?? [];
  const by = new Map<string, { n: number; xg: number }>();
  for (const s of shots) { const k = String(s.situation); const v = by.get(k) ?? { n: 0, xg: 0 }; v.n++; v.xg += Number(s.expectedGoals) || 0; by.set(k, v); }
  console.log("So cu sut:", shots.length, "| situation that:", JSON.stringify(Object.fromEntries([...by].map(([k, v]) => [k, { cu_sut: v.n, xg: Math.round(v.xg * 100) / 100 }]))));
  console.log("xG parse (dang dung):", JSON.stringify(parseFotmobMatchXgDetails(props)));
  console.log("The/pham loi (parseFotmobMatchCards):", JSON.stringify(parseFotmobMatchCards(props)));
  console.log("Muc thong ke co chu card/foul:", JSON.stringify((props?.content?.stats?.Periods?.All?.stats ?? []).flatMap((g: any) => (g?.stats ?? []).filter((it: any) => /card|foul/i.test(`${it?.key} ${it?.title}`)).map((it: any) => ({ key: it.key, title: it.title, stats: it.stats })))));
  console.log("Trong tai:", JSON.stringify(refereePaths(props?.content), null, 1));
}

let ok = 0;
const finished: { id: string; home: string; away: string; date: string; pageUrl?: string }[] = [];
for (const url of urls) {
  console.log(`\n=== ${url}`);
  try {
    const props = await load(url);
    if (!props) continue;
    ok++;
    console.log("pageProps khoa cap 1:", Object.keys(props).join(","));
    if (props.content) reportMatch(props);
    const fx = parseFotmobLeague(props);
    console.log("Tran da xong doc duoc (parseFotmobLeague):", fx.length, fx.length ? "| vi du:" : "", fx.length ? JSON.stringify(fx[fx.length - 1]) : "");
    finished.push(...fx.filter((m) => m.pageUrl).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2));
  } catch (e) { console.log("LOI:", e instanceof Error ? e.message : e); }
  await sleep(1500);
}
for (const m of finished.slice(0, 2)) {
  console.log(`\n=== TRAN DA XONG ${m.date} ${m.home} vs ${m.away} (${m.id})\nhttps://www.fotmob.com${m.pageUrl}`);
  try { const props = await load(`https://www.fotmob.com${m.pageUrl}`); if (props) { ok++; reportMatch(props); } } catch (e) { console.log("LOI:", e instanceof Error ? e.message : e); }
  await sleep(1500);
}
if (!ok) process.exit(1);
