// Soi cac TRANG CONG KHAI cua FotMob (khong goi /api): xem co tai duoc khong, co __NEXT_DATA__ khong, doc duoc danh sach tran / xG khong. Chi doc, khong ghi.
// Tham so tuy chon FOTMOB_URLS (cach nhau dau cach). Mac dinh: trang tran, trang doi, trang giai do nguoi dung dua.
// Luu y: tran Lazio vs Frosinone (19/12/2026) CHUA da -> chua co xG; muon thu xG phai dung mot tran da xong.
import { parseFotmobLeague } from "../src/pipeline/xgMatches.ts";
import { parseFotmobMatchXgDetails } from "./step1-fetch-raw-xg-fotmob.ts";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const DEFAULT = [
  "https://www.fotmob.com/vi/matches/lazio-vs-frosinone/2t636u#5749794",
  "https://www.fotmob.com/vi/teams/8543/overview/lazio",
  "https://www.fotmob.com/leagues/55/overview/serie-a",
];
const urls = (process.env.FOTMOB_URLS?.trim() ? process.env.FOTMOB_URLS.trim().split(/\s+/) : DEFAULT);
let ok = 0;
for (const url of urls) {
  console.log(`\n=== ${url}`);
  try {
    const r = await fetch(url.split("#")[0], { headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" }, redirect: "follow", signal: AbortSignal.timeout(20000) });
    console.log("HTTP", r.status, "| url cuoi:", r.url);
    if (!r.ok) { console.log("  x-deny/server:", r.headers.get("server") ?? "-", "| cf-ray:", r.headers.get("cf-ray") ?? "-"); continue; }
    const html = await r.text();
    const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
    if (!raw) { console.log("Khong co __NEXT_DATA__ (trang thuan HTML hoac bi chan)."); continue; }
    ok++;
    const props = JSON.parse(raw)?.props?.pageProps ?? {};
    console.log("pageProps khoa cap 1:", Object.keys(props).join(","));
    const fx = parseFotmobLeague(props);
    console.log("Tran da xong doc duoc (parseFotmobLeague):", fx.length, fx.slice(0, 2));
    const xg = parseFotmobMatchXgDetails(props);
    console.log("xG tran (parseFotmobMatchXgDetails):", xg);
    const shots = props?.content?.shotmap?.shots;
    console.log("So cu sut trong shotmap:", Array.isArray(shots) ? shots.length : "(khong co)");
  } catch (e) { console.log("LOI:", e instanceof Error ? e.message : e); }
  await new Promise((r) => setTimeout(r, 1500));
}
if (!ok) process.exit(1);
