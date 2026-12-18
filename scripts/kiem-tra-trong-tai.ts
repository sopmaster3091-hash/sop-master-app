// Soi trang LiveScore: ten trong tai tim duoc + moi duong dan JSON co khoa "referee". Chi doc, khong ghi.
// Khong can tham so: neu thieu LIVESCORE_PAGE_URL thi tu chon toi da 3 tran (hom qua/hom nay/ngay mai, 5 giai) tu lich LiveScore.
// Co the truyen LIVESCORE_PAGE_URL (trang h2h hoac lineups; h2h se tu doi sang lineups vi khoi Referee chi co o trang lineups).
// Chi thu vai trang, dung spam; ton trong robots.txt / dieu khoan cua LiveScore.
import { parseRefereeFromHtml, refereePaths } from "../src/providers/refereePage.ts";
import { LiveScore, lineupsPageUrl } from "../src/providers/liveScore.ts";
import { seasonStartYearUtc } from "../src/time.ts";
import type { LeagueCode } from "../src/providers/types.ts";

const MAX_PAGES = 3;
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

async function pickUrls(): Promise<string[]> {
  const given = process.env.LIVESCORE_PAGE_URL?.trim();
  if (given) {
    const u = given.replace(/\/h2h\/?$/, "/lineups/");
    if (u !== given) console.log("Doi trang h2h -> lineups:", u);
    return [u];
  }
  console.log("Khong co LIVESCORE_PAGE_URL -> tu chon tran tu lich LiveScore.");
  const ls = new LiveScore(), season = seasonStartYearUtc(new Date());
  const out: string[] = [];
  for (const d of [-1, 0, 1]) {
    const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    for (const lg of ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"] as LeagueCode[]) {
      if (out.length >= MAX_PAGES) return out;
      try {
        const fx = (await ls.fixturesOnDate(lg, season, date))[0];
        if (fx) { out.push(lineupsPageUrl(fx)); console.log(`  chon ${lg} ${date}: ${fx.homeName} vs ${fx.awayName}`); }
      } catch (e) { console.log(`  ${date}: ${e instanceof Error ? e.message : e}`); break; }   // loi lich ngay: bo qua ngay do, khong thu lai tung giai
    }
  }
  return out;
}

const urls = await pickUrls();
if (!urls.length) { console.error("Khong chon duoc tran nao tu lich LiveScore (xem log tren). Co the dat LIVESCORE_PAGE_URL bang tay."); process.exit(1); }

let okPages = 0;
for (const url of urls) {
  console.log("\n=== ", url);
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/html", "accept-language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20000) });
    console.log("HTTP", r.status);
    if (!r.ok) continue;
    okPages++;
    const html = await r.text();
    console.log("Co __NEXT_DATA__:", html.includes('id="__NEXT_DATA__"'));
    console.log("Trong tai (parser dang dung):", parseRefereeFromHtml(html));
    console.log("Duong dan JSON co 'referee':", JSON.stringify(refereePaths(html), null, 2));
    const i = html.search(/Referee/i);
    console.log("Doan quanh chu 'Referee' trong HTML:", i < 0 ? "(khong co)" : html.slice(Math.max(0, i - 80), i + 160).replace(/\s+/g, " "));
  } catch (e) { console.log("LOI:", e instanceof Error ? e.message : e); }
  await new Promise((r) => setTimeout(r, 1500));
}
if (!okPages) process.exit(1);
