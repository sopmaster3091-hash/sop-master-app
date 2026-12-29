// Kiem tra Arbworld (moneyway) tu may chu that: co tai duoc bang HTTP thuong khong, co bi chan (Cloudflare...) khong, co bang du lieu khong.
// Khong ghi database. Luu HTML vao debug/arbworld-*.html de gui lai cho nguoi viet bo doc. Chay: node --experimental-strip-types scripts/kiem-tra-arbworld.ts
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "https://arbworld.net";
const PAGES: { name: string; path: string }[] = [
  { name: "moneyway-1x2", path: "/moneyway/football/1x2" },
  { name: "dropping-1x2", path: "/dropping-odds/football/1x2" },
  { name: "moneyway-ou25", path: "/moneyway/football/over-under-2-5" },
  { name: "moneyway-cs", path: "/moneyway/football/correct-score" },
];
const UA = "Mozilla/5.0 (Linux; Android 13; A202SH) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
mkdirSync("debug", { recursive: true });

let blocked = 0;
for (const p of PAGES) {
  const url = BASE + p.path;
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9", accept: "text/html" }, redirect: "follow" });
    const html = await r.text();
    writeFileSync(`debug/arbworld-${p.name}.html`, html);
    const tables = (html.match(/<table/gi) ?? []).length, rows = (html.match(/<tr[\s>]/gi) ?? []).length;
    // Trang that co dong "CAPTCHA_REQUIRED = false": chi tinh chan khi co trang thu thach that hoac co bat captcha.
    const challenge = /just a moment|cf-chl|attention required|access denied|CAPTCHA_REQUIRED\s*=\s*true/i.test(html);
    if (!r.ok || challenge || tables === 0) blocked++;
    console.log(`${p.name}: HTTP ${r.status}, ${html.length} ky tu, ${tables} bang, ${rows} dong, ${challenge ? "CO DAU HIEU BI CHAN" : "khong thay chan"}`);
  } catch (e) { blocked++; console.log(`${p.name}: LOI ${e instanceof Error ? e.message : String(e)}`); }
}
console.log(blocked === 0 ? "KET LUAN: tai duoc bang HTTP thuong, co bang du lieu." : `KET LUAN: ${blocked}/${PAGES.length} trang khong dung duoc bang HTTP thuong (can trinh duyet that hoac doi nguon).`);
