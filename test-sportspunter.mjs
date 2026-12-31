// File TEST doc lap: cao thu 2 trang SportsPunter va tinh keo chap the chuan. Xoa file la het.
const MATCH = process.env.MATCH || "leeds-vs-everton";
const BASE = "https://www.sportspunter.com";
const L = "/sports-betting/soccer/england/premier-league";
const PATHS = { total: `${L}/over-under-betting/${MATCH}/total-cards/`, most: `${L}/match-betting/${MATCH}/most-cards/` };
// Stealth Playwright Browser cho phep lach Cloudflare / WAF 403 HTTP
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
    "--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  ],
});

const context = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  locale: "en-GB",
  timezoneId: "Europe/London",
  extraHTTPHeaders: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8",
  },
});

await context.addInitScript(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  window.chrome = { runtime: {}, loadTimes: () => {}, csi: () => {}, app: {} };
  Object.defineProperty(navigator, "languages", { get: () => ["en-GB", "en-US", "en"] });
});

async function get(p) {
  const page = await context.newPage();
  try {
    const res = await page.goto(BASE + p, { waitUntil: "domcontentloaded", timeout: 30000 });
    const status = res ? res.status() : 0;
    const ok = status >= 200 && status < 300;
    const text = res ? await res.text() : await page.content();
    await page.close();
    return {
      status,
      ok,
      text: async () => text,
    };
  } catch (err) {
    await page.close().catch(() => {});
    throw err;
  }
}
const fail = (m) => { console.log("KHONG LAY DUOC:", m); process.exit(1); };

const table = (html) => {
  const i = html.search(/id="oddstable\d+"/);
  return i < 0 ? null : html.slice(i, html.indexOf("</table>", i)).replace(/<!--[\s\S]*?-->/g, "");
};

async function page(name) {
  const r = await get(PATHS[name]).catch((e) => fail(`${name}: ${e.message}`));
  console.log(name, "HTTP", r.status);
  if (!r.ok) fail(`${name}: HTTP ${r.status}`);
  return table(await r.text()) ?? fail(`${name}: khong thay bang keo (co the bi chan hoac tran khong con)`);
}

const rb = await get("/robots.txt").catch((e) => fail(`robots.txt: ${e.message}`));
if (!rb.ok && rb.status !== 404) fail(`robots.txt HTTP ${rb.status}`);
let on = false;
for (const l of (rb.ok ? await rb.text() : "").split("\n")) {
  const [k, ...v] = l.split("#")[0].split(":"), val = v.join(":").trim();
  if (/^user-agent$/i.test(k.trim())) on = val === "*";
  else if (on && /^disallow$/i.test(k.trim()) && val && Object.values(PATHS).some((p) => p.startsWith(val))) fail("robots.txt cam: " + val);
}
const wait = () => new Promise((s) => setTimeout(s, 3000));

// Tong the: chi dong chinh (bien 0.97..1.12, hai gia can nhat)
await wait();
let line = null; const totals = [];
for (const tr of (await page("total")).split("<tr")) {
  const h = />Over (\d+(?:\.\d+)?)</.exec(tr);
  if (h) { line = Number(h[1]); continue; }
  const p = [...tr.matchAll(/>(\d+\.\d+)<\/a>/g)].map((m) => Number(m[1]));
  if (line !== null && p.length === 2) totals.push({ line, a: p[0], b: p[1] });
}
const main = totals.filter((t) => { const m = 1 / t.a + 1 / t.b; return m >= 0.97 && m <= 1.12; })
  .sort((x, y) => Math.abs(x.a - x.b) - Math.abs(y.a - y.b))[0] ?? fail("khong co dong Tong the");
console.log(`TONG THE: ${main.line}  Tai ${main.a} / Xiu ${main.b}`);

// Most Cards: bo loi nha cai, lay trung binh cac dong
await wait();
const mt = await page("most");
if (!/>\s*Draw\s*</.test(mt)) fail("Most Cards doi cot");
const rows = mt.split("<tr").map((tr) => [...tr.matchAll(/<b>(\d+(?:\.\d+)?)<\/b>/g)].map((m) => Number(m[1]))).filter((p) => p.length === 3);
if (!rows.length) fail("khong co dong Most Cards");
const P = [0, 1, 2].map((i) => rows.reduce((s, r) => s + (1 / r[i]) / (1 / r[0] + 1 / r[1] + 1 / r[2]), 0) / rows.length);
console.log(`MOST CARDS (chu/hoa/khach): ${rows[0].join(" / ")} -> xac suat ${P.map((x) => (100 * x).toFixed(1) + "%").join(" / ")}`);

// Mo hinh: the moi doi theo Poisson, tim cap (chu, khach) khop ca hai thi truong
const pois = (mu) => { const a = [Math.exp(-mu)]; for (let k = 1; k <= 20; k++) a.push(a[k - 1] * mu / k); return a; };
function dist(h, a) {
  const x = pois(h), y = pois(a), diff = new Map(); let over = 0, under = 0;
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
    const p = x[i] * y[j];
    diff.set(i - j, (diff.get(i - j) || 0) + p);
    if (i + j > main.line) over += p; else if (i + j < main.line) under += p;
  }
  let w = 0, d = 0, l = 0;
  for (const [k, p] of diff) { if (k > 0) w += p; else if (k < 0) l += p; else d += p; }
  return { diff, w, d, l, over: over / (over + under) };
}
const pOver = (1 / main.a) / (1 / main.a + 1 / main.b);
let best = null;
for (let h = 0.2; h <= 8; h += 0.02) for (let a = 0.2; a <= 8; a += 0.02) {
  const m = dist(h, a), e = (m.w - P[0]) ** 2 + (m.d - P[1]) ** 2 + (m.l - P[2]) ** 2 + (m.over - pOver) ** 2;
  if (!best || e < best.e) best = { e, h, a, m };
}
console.log(`KY VONG THE: chu ${best.h.toFixed(2)}, khach ${best.a.toFixed(2)} | mo hinh ${[best.m.w, best.m.d, best.m.l].map((x) => (100 * x).toFixed(1) + "%").join(" / ")}`);
// Xac suat thang/thua cua cua CHU o muc chap (hoa keo thi hoan tien)
const at = (hc) => { let w = 0, l = 0; for (const [k, p] of best.m.diff) { if (k + hc > 0) w += p; else if (k + hc < 0) l += p; } return { w, l }; };
const table2 = [-1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5].map((hc) => { const { w, l } = at(hc); return { hc, chu: (w + l) / w, khach: (w + l) / l }; });
for (const t of table2) console.log(`  chap chu ${t.hc > 0 ? "+" : ""}${t.hc}: gia chuan ${t.chu.toFixed(2)} / ${t.khach.toFixed(2)}`);
const fair = [...table2].sort((x, y) => Math.abs(x.chu - x.khach) - Math.abs(y.chu - y.khach))[0];
console.log(`KEO CHAP CHUAN: chu ${fair.hc > 0 ? "+" : ""}${fair.hc} (${fair.chu.toFixed(2)} / ${fair.khach.toFixed(2)})`);

// Keo that tu API (module co san cua app). USE_API=false thi chi luu so cao duoc.
const e = process.env;
const dv = (a, b) => (1 / a) / (1 / a + 1 / b);   // xac suat cua A sau khi bo loi nha cai
const pct = (x) => (100 * x).toFixed(1);
let r = { hcp: null, main: null, why: [] }, apiP = "", ctP = "";
if (e.USE_API === "true") {
  try {
    const { CardOddsApi } = await import("./extra/cardOddsApi.ts");
    const api = new CardOddsApi(e.ODDS_API_KEY ?? "", e.ODDSPAPI_KEY ?? "", undefined, undefined, (e.ODDSPAPI_BOOKMAKERS || "pinnacle").split(","));
    const [home, away] = MATCH.split("-vs-").map((x) => [x.replace(/-/g, " ")]);
    r = await api.forMatch({ league: "EPL", home, away });
  } catch (x) { console.log("API loi:", x.message); }
  if (r.why.length) console.log("API ghi chu:", r.why.join(" | "));
  if (r.hcp && Number.isInteger(r.hcp.line * 2)) {
    const { w, l } = at(r.hcp.line);
    apiP = pct(dv(r.hcp.a, r.hcp.b)); ctP = pct(w / (w + l));
    console.log(`CHAP  API: chu ${r.hcp.line} (${r.hcp.a} / ${r.hcp.b}) -> chu an ${apiP}% | cong thuc cung muc: ${ctP}% | cong thuc chon muc ${fair.hc}`);
  } else console.log("CHAP API:", r.hcp ? `muc ${r.hcp.line} (le 1/4, chua so)` : "khong co");
  if (r.main) console.log(`TX    API: ${r.main.line} (${r.main.a} / ${r.main.b}) | cao: ${main.line} (${main.a} / ${main.b})`);
  else console.log("TX API: khong co");
}

// Luu lai va so sanh tren toan bo so da luu
const { readFileSync, writeFileSync, mkdirSync, existsSync } = await import("node:fs");
const FILE = "data/so_sanh_the.csv";
const HEAD = "luc,tran,most_cards,cao_tx,cao_tai,cao_xiu,mu_chu,mu_khach,ct_chap,api_chap,api_chu,api_khach,api_tx,api_tai,api_xiu,ct_pct,api_pct";
const row = [new Date().toISOString(), MATCH, rows[0].join("/"), main.line, main.a, main.b, best.h.toFixed(2), best.a.toFixed(2), fair.hc,
  r.hcp?.line ?? "", r.hcp?.a ?? "", r.hcp?.b ?? "", r.main?.line ?? "", r.main?.a ?? "", r.main?.b ?? "", ctP, apiP].join(",");
const old = existsSync(FILE) ? readFileSync(FILE, "utf8").trim().split("\n").slice(1) : [];
mkdirSync("data", { recursive: true });
writeFileSync(FILE, [HEAD, ...old, row].join("\n") + "\n");
console.log("DA LUU", FILE);
// Moi tran chi tinh lan so sanh moi nhat
const last = new Map([...old, row].map((x) => x.split(",")).filter((c) => c[15] && c[16]).map((c) => [c[1] + c[0].slice(0, 10), c]));
const diff = [...last.values()].map((c) => c[15] - c[16]);
if (diff.length) {
  const avg = (a) => (a.reduce((s, x) => s + x, 0) / a.length).toFixed(1);
  console.log(`TONG KET ${diff.length} tran: cong thuc lech trung binh ${avg(diff)} diem % (tuyet doi ${avg(diff.map(Math.abs))})`);
} else console.log("TONG KET: chua co tran nao du ca cao va API");
await browser.close().catch(() => {});
console.log("LAY DUOC");
