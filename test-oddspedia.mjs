// File TEST doc lap (v2): Cao duy nhat 2 danh muc KEO CHAP THE va TAI/XIU THE tu Oddspedia qua API JSON ngam
// Run: node test-oddspedia-v2.mjs "https://oddspedia.com/football/coventry-city-bournemouth-49064"
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";

const URL_INPUT = process.env.URL || process.argv[2] || "https://oddspedia.com/football/coventry-city-bournemouth-49064";
const BASE_URL = "https://oddspedia.com";

function parseMatchId(str) {
  const m = str.match(/-(\d+)(?:\?|#|$)/) || str.match(/^(\d+)$/);
  return m ? m[1] : null;
}

const matchId = parseMatchId(URL_INPUT);
if (!matchId) {
  console.log("❌ KHONG LAY DUOC: URL hoac Match ID khong hop le:", URL_INPUT);
  process.exit(1);
}

console.log(`🚀 Bat dau cao 2 danh muc keo the (Chap & T/X) Oddspedia cho Match ID: ${matchId}...`);

const headers = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
  "Referer": `${BASE_URL}/`,
  "Origin": BASE_URL,
  "Sec-Ch-Ua": '"Chromium";v="131", "Not_A Brand";v="24", "Google Chrome";v="131"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "empty",
  "Sec-Fetch-Mode": "cors",
  "Sec-Fetch-Site": "same-origin"
};

const apiUrl = `${BASE_URL}/api/v1/getMatchOdds?id=${matchId}&geoCode=VN&status=all&platform=desktop`;

async function fetchOdds() {
  try {
    const res = await fetch(apiUrl, { headers, signal: AbortSignal.timeout(15000) });
    console.log(`HTTP Status: ${res.status}`);
    if (!res.ok) {
      console.log(`❌ KHONG LAY DUOC: API Tra ve HTTP ${res.status}`);
      process.exit(1);
    }
    const json = await res.json();
    const oddsData = json?.data?.odds ?? json?.odds ?? [];
    
    if (!oddsData.length) {
      console.log("⚠️ Khong co du lieu odds trong phan phan hoi API.");
    }

    const totalCards = [];
    const asianHandicapCards = [];

    for (const market of oddsData) {
      const name = String(market?.name ?? market?.market_name ?? "").toLowerCase();

      // 1. Keo Tai / Xiu Tong so the (Total Cards)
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

      // 2. Keo Chap The Chau A (Asian Handicap Cards)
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

    console.log("==========================================");
    console.log(`✅ KET QUA CAO KEO THE ODDSPEDIA (Match ${matchId}) - 2 DANH MUC CHUAN:`);
    console.log(`📊 1. KEO TAI / XIU THE (Total Cards - ${totalCards.length} moc line):`);
    totalCards.forEach(t => console.log(`   Line ${t.line}: Tai ${t.over || '-'} / Xiu ${t.under || '-'} [${t.bookmaker}]`));

    console.log(`⚖️ 2. KEO CHAP THE CHAU A (Asian Handicap Cards - ${asianHandicapCards.length} moc line):`);
    asianHandicapCards.forEach(h => console.log(`   Line ${h.line > 0 ? '+' : ''}${h.line}: Chu ${h.home || '-'} / Khach ${h.away || '-'} [${h.bookmaker}]`));
    console.log("==========================================");

    // Luu file CSV so sanh
    const FILE = "data/oddspedia_cards_2mkt.csv";
    const HEAD = "luc,match_id,total_cards_lines,handicap_cards_lines";
    const row = [new Date().toISOString(), matchId, totalCards.length, asianHandicapCards.length].join(",");
    mkdirSync("data", { recursive: true });
    const old = existsSync(FILE) ? readFileSync(FILE, "utf8").trim().split("\n").slice(1) : [];
    writeFileSync(FILE, [HEAD, ...old, row].join("\n") + "\n");
    console.log("💾 DA LUU KET QUA VAO:", FILE);
    console.log("LAY DUOC");

  } catch (err) {
    console.log("❌ KHONG LAY DUOC: Loi ngoai le:", err.message);
    process.exit(1);
  }
}

fetchOdds();
