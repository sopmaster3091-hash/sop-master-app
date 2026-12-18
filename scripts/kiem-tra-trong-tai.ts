// Soi MOT trang LiveScore: ten trong tai tim duoc + moi duong dan JSON co khoa "referee". Chi doc, khong ghi.
// Chay: LIVESCORE_PAGE_URL="https://www.livescore.com/en/football/.../<id>/h2h/" node --experimental-strip-types --no-warnings scripts/kiem-tra-trong-tai.ts
// Chi thu vai trang, dung spam; ton trong robots.txt / dieu khoan cua LiveScore.
import { parseRefereeFromHtml, refereePaths } from "../src/providers/refereePage.ts";

const url = process.env.LIVESCORE_PAGE_URL;
if (!url) throw new Error("thieu LIVESCORE_PAGE_URL");
const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", accept: "text/html", "accept-language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20000) });
console.log("HTTP", r.status);
if (!r.ok) process.exit(1);
const html = await r.text();
console.log("Co __NEXT_DATA__:", html.includes('id="__NEXT_DATA__"'));
console.log("Trong tai (parser dang dung):", parseRefereeFromHtml(html));
console.log("Duong dan JSON co 'referee':", JSON.stringify(refereePaths(html), null, 2));
const i = html.search(/Referee/i);
console.log("Doan quanh chu 'Referee' trong HTML:", i < 0 ? "(khong co)" : html.slice(Math.max(0, i - 80), i + 160).replace(/\s+/g, " "));
