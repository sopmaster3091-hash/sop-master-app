// Thu lay keo the oddschecker bang trinh duyet that cho MOT tran, in ket qua doc duoc, luu anh chup + HTML vao debug/.
//   npm i --no-save playwright && npx playwright install --with-deps chromium
//   node --experimental-strip-types --no-warnings scripts/debug-oddschecker-cards.ts https://www.oddschecker.com/football/english/premier-league/aston-villa-v-leeds/winner
// (Tren GitHub: workflow "Kiem tra oddschecker" lam san, bam Run workflow roi tai artifact.)
import { openOddscheckerBrowser } from "../extra/oddscheckerBrowser.ts";
import { eventsFromHtml, OC_LEAGUE_PATH, parseCardsHtml, pickCardLines } from "../extra/oddscheckerCards.ts";

const arg = process.argv[2];
if (!arg) throw new Error("thieu URL tran oddschecker");
const m = /^https:\/\/www\.oddschecker\.com\/(football\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+-v-[a-z0-9-]+)(?:\/[a-z0-9-]*)?$/.exec(arg.split(/[?#]/)[0]);
if (!m) throw new Error("URL khong dung dang https://www.oddschecker.com/football/<nuoc>/<giai>/<nha>-v-<khach>/winner");
const br = await openOddscheckerBrowser({ debugDir: "debug" });
try {
  const lg = Object.values(OC_LEAGUE_PATH).find((p) => m[1].startsWith(p + "/"));
  if (lg) { const ev = eventsFromHtml(await br.hubHtml(lg), lg); console.log(`Trang giai ${lg}: ${ev.length} link tran`, ev.slice(0, 5).map((x) => `${x.homeSlug} v ${x.awaySlug}`)); }
  const html = await br.cardsHtml(m[1]);
  const p = parseCardsHtml(html);
  console.log("Thi truong", p.marketId, "| nha cai:", p.books.size, "| van de:", p.problems);
  for (const [code, byLine] of p.books) console.log(code.padEnd(4), (p.bookNames.get(code) ?? "").padEnd(18), [...byLine].sort((a, b) => a[0] - b[0]).map(([l, c]) => `${l}: ${c.over ?? "-"}/${c.under ?? "-"}`).join(" | "));
  const pick = pickCardLines(p, (process.env.ODDSCHECKER_BOOKMAKER ?? "").split(",").filter(Boolean));
  console.log("Chon:", pick ? { bookmaker: pick.bookmaker, main: pick.main, soDong: pick.lines.length, bo: pick.why } : null);
} finally { await br.close(); }
