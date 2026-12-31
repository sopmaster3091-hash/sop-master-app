// File TEST tu dong cao KEO THE (Total Cards & Asian Handicap Cards) cho 8 GIAI HANG DAU CHAU AU trong ngay
// Su dung Playwright Stealth de lach Cloudflare 403
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";

const INPUT = process.env.DATE || process.env.URL || process.argv[2] || "2027-01-02";
const BASE_URL = "https://oddspedia.com";

let pw;
try {
  const extra = await import("playwright-extra");
  const stealthModule = await import("puppeteer-extra-plugin-stealth");
  const stealth = typeof stealthModule === "function" ? stealthModule : (stealthModule.default || stealthModule);
  extra.chromium.use(stealth());
  pw = extra;
} catch {
  pw = await import("playwright");
}

const ALLOWED_TOP_8 = [
  "premier league", "la liga", "serie a", "bundesliga", "ligue 1",
  "champions league", "europa league", "conference league"
];

const FORBIDDEN_KEYWORDS = [
  "copa del rey", "carabao cup", "fa cup", "dfb pokal", "knvb",
  "championship", "trophy", "u21", "u19", "eredivisie", "segunda",
  "liga 2", "serie b", "ligue 2", "friendly", "exhibition", "women"
];

function isTop8League(leagueName) {
  if (!leagueName) return false;
  const l = leagueName.toLowerCase();
  if (FORBIDDEN_KEYWORDS.some(k => l.includes(k))) return false;
  return ALLOWED_TOP_8.some(k => l.includes(k));
}

function formatTodayDate() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function parseMatchId(str) {
  if (!str) return null;
  const m = str.match(/-(\d+)(?:\?|#|$)/) || str.match(/^(\d+)$/);
  return m ? m[1] : null;
}

async function main() {
  console.log("🚀 Dang khoi tao Trinh duyet Playwright Stealth...");
  const browser = await pw.chromium.launch({
    headless: true,
    args: [
      "--disable-blink-features=AutomationControlled",
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--window-size=1920,1080",
      "--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ]
  });

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    locale: "en-GB",
    timezoneId: "Europe/London",
    extraHTTPHeaders: {
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8"
    }
  });

  const page = await context.newPage();

  // Load trang chu de lay Cloudflare Clearance Cookie / Session
  console.log("🌐 Dang ket noi den Oddspedia qua Playwright...");
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  } catch (e) {
    console.log(`⚠️ Canh bao tao session: ${e.message}`);
  }

  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(INPUT) || INPUT.toLowerCase() === "today";
  const targetDate = INPUT.toLowerCase() === "today" ? formatTodayDate() : INPUT;

  let matchList = [];

  if (isDate) {
    console.log(`==========================================`);
    console.log(`🚀 CHE DO CAO TU DONG (TOP 8 GIAI HANG DAU): DANG TIM CAC TRAN NGAY ${targetDate}`);
    console.log(`==========================================`);

    const apiUrl = `${BASE_URL}/api/v1/getMatches?date=${targetDate}&sport=football&popular=false&geoCode=VN&platform=desktop`;
    
    // Evaluate fetch bên trong trang Playwright để dùng session / cookies chuẩn
    const resData = await page.evaluate(async (url) => {
      try {
        const r = await fetch(url);
        return { status: r.status, json: r.ok ? await r.json() : null };
      } catch (e) {
        return { status: 0, error: e.message };
      }
    }, apiUrl);

    console.log(`API getMatches Status: ${resData.status}`);

    if (resData.status === 200 && resData.json) {
      const matchesRaw = resData.json?.data?.matches ?? resData.json?.matches ?? resData.json?.data ?? [];
      const list = Array.isArray(matchesRaw) ? matchesRaw : Object.values(matchesRaw);

      for (const item of list) {
        if (!item) continue;
        const id = String(item.id || item.match_id || item.id_match || "");
        if (!id) continue;
        const ht = item.ht || item.home_team || item.homeTeam?.name || "Home";
        const at = item.at || item.away_team || item.awayTeam?.name || "Away";
        const league = item.league_name || item.league || item.c_name || item.category_name || "";

        if (isTop8League(league)) {
          const title = `${ht} vs ${at} (${league})`;
          matchList.push({ id, title, league, url: item.url || item.match_url || `${BASE_URL}/football/${id}` });
        }
      }
    } else {
      console.log(`❌ API getMatches tra ve HTTP ${resData.status}. Thu phuong an parse HTML...`);
    }

    if (!matchList.length) {
      console.log(`⚠️ Khong tim thay tran dau Top 8 nao cho ngay ${targetDate}.`);
      await browser.close();
      process.exit(1);
    }

    console.log(`✅ Tim thay ${matchList.length} tran dau thuoc Top 8 Giai trong ngay ${targetDate}!`);
  } else {
    const singleId = parseMatchId(INPUT);
    if (!singleId) {
      console.log(`❌ KHONG LAY DUOC: Gia tri dau vao "${INPUT}" khong phai Ngay (YYYY-MM-DD) hoac URL/ID tran dau.`);
      await browser.close();
      process.exit(1);
    }
    matchList = [{ id: singleId, title: INPUT, url: INPUT }];
  }

  const results = [];
  let countWithCards = 0;

  for (let i = 0; i < matchList.length; i++) {
    const m = matchList[i];
    console.log(`\n[${i + 1}/${matchList.length}] Dang cao keo the: ${m.title} (ID: ${m.id})...`);

    const oddsApiUrl = `${BASE_URL}/api/v1/getMatchOdds?id=${m.id}&geoCode=VN&status=all&platform=desktop`;

    const oddsRes = await page.evaluate(async (url) => {
      try {
        const r = await fetch(url);
        return { status: r.status, json: r.ok ? await r.json() : null };
      } catch (e) {
        return { status: 0, error: e.message };
      }
    }, oddsApiUrl);

    if (oddsRes.status === 200 && oddsRes.json) {
      const oddsData = oddsRes.json?.data?.odds ?? oddsRes.json?.odds ?? [];
      const totalCards = [];
      const asianHandicapCards = [];

      for (const market of oddsData) {
        const name = String(market?.name ?? market?.market_name ?? "").toLowerCase();

        // 1. Total Cards (Tai / Xiu The)
        if (name.includes("total cards") || name.includes("cards over/under")) {
          for (const lineObj of market?.lines ?? []) {
            const lineVal = parseFloat(lineObj?.line_value ?? lineObj?.handicap);
            if (Number.isFinite(lineVal)) {
              totalCards.push({
                line: lineVal,
                over: parseFloat(lineObj?.over ?? lineObj?.o),
                under: parseFloat(lineObj?.under ?? lineObj?.u),
                bookmaker: lineObj?.bookmaker_name ?? "Marathonbet"
              });
            }
          }
        }

        // 2. Asian Handicap Cards (Chap The Chau A)
        if (name.includes("handicap cards") || name.includes("cards handicap")) {
          for (const lineObj of market?.lines ?? []) {
            const lineVal = parseFloat(lineObj?.line_value ?? lineObj?.handicap);
            if (Number.isFinite(lineVal)) {
              asianHandicapCards.push({
                line: lineVal,
                home: parseFloat(lineObj?.home ?? lineObj?.h1),
                away: parseFloat(lineObj?.away ?? lineObj?.h2),
                bookmaker: lineObj?.bookmaker_name ?? "Marathonbet"
              });
            }
          }
        }
      }

      if (totalCards.length > 0 || asianHandicapCards.length > 0) {
        countWithCards++;
        results.push({ matchId: m.id, matchTitle: m.title, totalCards, asianHandicapCards });
        console.log(`   ✅ Co KEO THE! Total Cards: ${totalCards.length} line | Handicap Cards: ${asianHandicapCards.length} line`);
        if (totalCards.length > 0) {
          const t = totalCards[0];
          console.log(`      📊 TX The: Line ${t.line} (Tai ${t.over || '-'} / Xiu ${t.under || '-'}) [${t.bookmaker}]`);
        }
        if (asianHandicapCards.length > 0) {
          const h = asianHandicapCards[0];
          console.log(`      ⚖️ Chap The: Line ${h.line > 0 ? '+' : ''}${h.line} (Chu ${h.home || '-'} / Khach ${h.away || '-'}) [${h.bookmaker}]`);
        }
      } else {
        console.log(`   ⚪ Chua co keo the hoac nha cai chua ra keo cho tran nay.`);
      }
    } else {
      console.log(`   ❌ Loi goi API getMatchOdds: HTTP ${oddsRes.status}`);
    }

    await new Promise(r => setTimeout(r, 500));
  }

  await browser.close();

  console.log(`\n==========================================`);
  console.log(`TỔNG KẾT CAO NGÀY ${targetDate} (TOP 8 GIẢI):`);
  console.log(`- Tong so tran quet: ${matchList.length}`);
  console.log(`- So tran CO KEO THE: ${countWithCards}`);
  console.log(`==========================================`);

  if (results.length > 0) {
    const FILE = "data/oddspedia_cards.csv";
    const HEAD = "luc,match_id,tran_dau,total_lines,handicap_lines";
    const rows = results.map(r => [
      new Date().toISOString(),
      r.matchId,
      `"${r.matchTitle.replace(/"/g, '""')}"`,
      r.totalCards.length,
      r.asianHandicapCards.length
    ].join(","));

    mkdirSync("data", { recursive: true });
    const old = existsSync(FILE) ? readFileSync(FILE, "utf8").trim().split(/\r?\n/).slice(1) : [];
    writeFileSync(FILE, [HEAD, ...old, ...rows].join("\n") + "\n");
    console.log(`💾 DA LUU ${results.length} TRAN CO KEO THE VAO: ${FILE}`);
    console.log("LAY DUOC");
  } else {
    console.log("⚠️ Khong co tran nào thuộc Top 8 có kèo thẻ để lưu.");
  }
}

main();\n