// File TEST tu dong cao KEO THE (Total Cards & Asian Handicap Cards) CHO 8 GIAI HANG DAU CHAU AU bang Playwright Stealth
// Usage: node test-oddspedia.mjs [DATE or URL]
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";

const INPUT = process.env.DATE || process.env.URL || process.argv[2] || "2027-01-02";
const BASE_URL = "https://oddspedia.com";

const ALLOWED_TOP_8_KEYWORDS = [
  "premier league", "english premier league", "eng.1",
  "la liga", "laliga", "spanish laliga", "esp.1",
  "serie a", "italian serie a", "ita.1",
  "bundesliga", "german bundesliga", "ger.1",
  "ligue 1", "french ligue 1", "fra.1",
  "champions league", "uefa champions league", "uefa.champions",
  "europa league", "uefa europa league", "uefa.europa",
  "conference league", "uefa conference league", "uefa.europa.conf"
];

const FORBIDDEN_KEYWORDS = [
  "copa del rey", "carabao cup", "fa cup", "dfb pokal", "knvb", 
  "championship", "trophy", "u21", "u19", "eredivisie", "segunda", 
  "liga 2", "serie b", "ligue 2", "friendly", "exhibition"
];

function isTop8League(tournamentName) {
  if (!tournamentName) return false;
  const tLower = tournamentName.toLowerCase();
  const tNoSpace = tLower.replace(/\s+/g, "").replace(/-/g, "");
  
  if (["champions league", "europa league", "conference league"].some(u => tLower.includes(u))) {
    return true;
  }
  
  if (FORBIDDEN_KEYWORDS.some(bad => tLower.includes(bad))) {
    return false;
  }
  
  return ALLOWED_TOP_8_KEYWORDS.some(top => tLower.includes(top) || tNoSpace.includes(top.replace(/\s+/g, "")));
}

function formatTodayDate() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return yyyy + "-" + mm + "-" + dd;
}

function parseMatchId(str) {
  if (!str) return null;
  const m = str.match(/-(\d+)(?:\?|#|$)/) || str.match(/^(\d+)$/);
  return m ? m[1] : null;
}

let browserContext = null;

async function initBrowser() {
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

  browserContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    locale: "en-GB",
    timezoneId: "Europe/London",
    extraHTTPHeaders: {
      "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8"
    }
  });

  await browserContext.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    window.chrome = { runtime: {}, loadTimes: () => {}, csi: () => {}, app: {} };
  });

  const page = await browserContext.newPage();
  console.log("# Bat dau trinh duyet Playwright Stealth de lach Cloudflare...");
  console.log("⏳ Dang truy cap trang de nhan Cloudflare token...");
  await page.goto(BASE_URL + "/football", { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(3000);
  return page;
}

async function fetchJsonInBrowser(page, targetUrl) {
  return await page.evaluate(async (urlStr) => {
    try {
      const res = await fetch(urlStr, {
        headers: {
          "Accept": "application/json, text/plain, */*",
          "X-Requested-With": "XMLHttpRequest"
        }
      });
      if (!res.ok) return { status: res.status, error: "HTTP " + res.status };
      const json = await res.json();
      return { status: 200, data: json };
    } catch (err) {
      return { status: 0, error: err.message };
    }
  }, targetUrl);
}

// 1. Fetch cards odds for a single match ID
async function fetchOddsForMatch(page, matchId, matchTitle = "") {
  const apiUrl = BASE_URL + "/api/v1/getMatchOdds?id=" + matchId + "&geoCode=VN&status=all&platform=desktop";
  const result = await fetchJsonInBrowser(page, apiUrl);
  if (!result || result.status !== 200 || !result.data) return null;

  const json = result.data;
  const oddsData = json?.data?.odds ?? json?.odds ?? [];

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

  return { matchId, matchTitle, totalCards, asianHandicapCards };
}

// 2. Fetch match list for a specific date from Oddspedia API
async function getMatchesForDate(page, targetDate) {
  console.log("🔍 Tu dong lay danh sach tat ca tran dau ngay " + targetDate + " tu Oddspedia...");
  const apiUrl = BASE_URL + "/api/v1/getMatches?date=" + targetDate + "&sport=football&popular=false&geoCode=VN&platform=desktop";
  
  const result = await fetchJsonInBrowser(page, apiUrl);
  if (!result || result.status !== 200 || !result.data) {
    console.log("❌ API getMatches loi: " + (result?.error || "No response"));
    return [];
  }

  const json = result.data;
  
  // Trích xuất danh sách trận đấu linh hoạt từ mọi cấu trúc JSON có thể có
  let rawList = [];
  if (Array.isArray(json?.data?.matches)) {
    rawList = json.data.matches;
  } else if (json?.data?.matches && typeof json.data.matches === "object") {
    rawList = Object.values(json.data.matches);
  } else if (Array.isArray(json?.data)) {
    rawList = json.data;
  } else if (json?.data && typeof json.data === "object") {
    if (Array.isArray(json.data.categories)) {
      for (const cat of json.data.categories) {
        const catMatches = cat.matches || cat.events || [];
        const cName = cat.c_name || cat.name || "";
        for (const m of catMatches) {
          rawList.push({ ...m, _categoryName: cName });
        }
      }
    } else {
      rawList = Object.values(json.data);
    }
  } else if (Array.isArray(json?.matches)) {
    rawList = json.matches;
  }

  const matches = [];

  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id || item.match_id || item.id_match || "");
    if (!id) continue;
    
    const ht = item.ht || item.home_team || item.homeTeam?.name || item.home_team_name || "Home";
    const at = item.at || item.away_team || item.awayTeam?.name || item.away_team_name || "Away";
    const league = item._categoryName || item.league_name || item.league || item.c_name || item.category_name || item.category?.name || "";
    
    // Loc chi lay TOP 8 GIAI HANG DAU CHAU AU (Neu co ten league, neu khong co ten league thi giu lai de test)
    if (league && !isTop8League(league)) {
      continue;
    }

    const title = ht + " vs " + at + (league ? " (" + league + ")" : "");
    matches.push({ id, title, league, url: item.url || item.match_url || (BASE_URL + "/football/" + id) });
  }

  return matches;
}

async function main() {
  let mainPage = null;
  try {
    mainPage = await initBrowser();

    const isDate = /^\d{4}-\d{2}-\d{2}$/.test(INPUT) || INPUT.toLowerCase() === "today";
    const targetDate = INPUT.toLowerCase() === "today" ? formatTodayDate() : INPUT;

    let matchList = [];

    if (isDate) {
      console.log("==========================================");
      console.log("🚀 CHE DO CAO TU DONG (TOP 8 GIAI HANG DAU): DANG TIM CAC TRAN NGAY " + targetDate);
      console.log("==========================================");
      matchList = await getMatchesForDate(mainPage, targetDate);
      if (!matchList.length) {
        console.log("⚠️ Khong tim thay tran dau Top 8 nao cho ngay " + targetDate + ".");
        process.exit(1);
      }
      console.log("✅ Tim thay " + matchList.length + " tran dau TOP 8 trong ngay " + targetDate + "!");
    } else {
      const singleId = parseMatchId(INPUT);
      if (!singleId) {
        console.log("❌ KHONG LAY DUOC: Gia tri dau vao " + JSON.stringify(INPUT) + " khong phai Ngay (YYYY-MM-DD) hoac URL/ID tran dau.");
        process.exit(1);
      }
      matchList = [{ id: singleId, title: INPUT, url: INPUT }];
    }

    const results = [];
    let countWithCards = 0;

    for (let i = 0; i < matchList.length; i++) {
      const m = matchList[i];
      console.log("\n[" + (i + 1) + "/" + matchList.length + "] Dang cao keo the Top 8: " + m.title + " (ID: " + m.id + ")...");
      
      const data = await fetchOddsForMatch(mainPage, m.id, m.title);
      if (data && (data.totalCards.length > 0 || data.asianHandicapCards.length > 0)) {
        countWithCards++;
        results.push(data);
        console.log("   ✅ Co KEO THE! Total Cards: " + data.totalCards.length + " line | Handicap Cards: " + data.asianHandicapCards.length + " line");
        if (data.totalCards.length > 0) {
          const t = data.totalCards[0];
          console.log("      📊 TX The: Line " + t.line + " (Tai " + (t.over || "-") + " / Xiu " + (t.under || "-") + ") [" + t.bookmaker + "]");
        }
        if (data.asianHandicapCards.length > 0) {
          const h = data.asianHandicapCards[0];
          console.log("      ⚖️ Chap The: Line " + (h.line > 0 ? "+" : "") + h.line + " (Chu " + (h.home || "-") + " / Khach " + (h.away || "-") + ") [" + h.bookmaker + "]");
        }
      } else {
        console.log("   ⚪ Chua co keo the hoac nha cai chua ra keo cho tran nay.");
      }

      if (matchList.length > 1) {
        await new Promise(r => setTimeout(r, 500));
      }
    }

    console.log("\n==========================================");
    console.log("TỔNG KẾT CAO NGÀY " + targetDate + " (TOP 8 GIẢI):");
    console.log("- Tong so tran Top 8 quet: " + matchList.length);
    console.log("- So tran CO KEO THE: " + countWithCards);
    console.log("==========================================");

    if (results.length > 0) {
      const FILE = "data/oddspedia_cards.csv";
      const HEAD = "luc,match_id,tran_dau,total_lines,handicap_lines";
      const rows = results.map(r => [
        new Date().toISOString(),
        r.matchId,
        '"' + r.matchTitle.replace(/"/g, '""') + '"',
        r.totalCards.length,
        r.asianHandicapCards.length
      ].join(","));

      mkdirSync("data", { recursive: true });
      const old = existsSync(FILE) ? readFileSync(FILE, "utf8").trim().split(/\r?\n/).slice(1) : [];
      writeFileSync(FILE, [HEAD, ...old, ...rows].join("\n") + "\n");
      console.log("💾 DA LUU " + results.length + " TRAN CO KEO THE VAO: " + FILE);
      console.log("LAY DUOC");
    } else {
      console.log("⚠️ Khong co tran nao co keo the de luu.");
    }
  } catch (err) {
    console.log("❌ LOI HE THONG: " + err.message);
    process.exit(1);
  } finally {
    if (browserContext) {
      await browserContext.browser().close().catch(() => {});
    }
  }
}

main();
