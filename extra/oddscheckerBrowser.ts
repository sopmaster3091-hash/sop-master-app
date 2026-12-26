// Dieu khien trinh duyet (Playwright) de lay HTML trang oddschecker co bang "Total Cards".
// Ly do: thi truong nay KHONG co URL rieng va gia khong nam trong HTML goc; trang tai no bang JS sau khi nguoi dung go "Total Cards" vao Market Search.
// Cac buoc duoi day lam lai dung thao tac tay cua nguoi dung (go tim kiem -> mo "Compare All Odds" -> "Show More").
//
// CHUA KIEM CHUNG tren trang that (noi viet code khong truy cap duoc oddschecker). Phan DOC HTML da kiem chung (oddscheckerCards.test.ts, du lieu that).
// Neu mot buoc that bai, loi noi ro buoc nao; voi debugDir se luu anh chup + HTML de sua. Playwright cai ngoai package.json (npm i --no-save playwright) - xem workflow.
import { mkdirSync, writeFileSync } from "node:fs";
import { OC_BASE, OcBlocked } from "./oddscheckerCards.ts";
import type { OcPages } from "./oddscheckerCards.ts";

export interface OcBrowserOptions { debugDir?: string; stepTimeoutMs?: number }
export interface OcBrowser extends OcPages { close(): Promise<void> }

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const BLOCK_RE = /just a moment|attention required|access denied|captcha|verify you are human|unusual traffic/i;
const TOTAL_CARDS_HEADER = `[...document.querySelectorAll('[class*="_MarketHeaderText_"]')].find((e) => e.textContent.trim() === "Total Cards")`;

export async function openOddscheckerBrowser(o: OcBrowserOptions = {}): Promise<OcBrowser> {
  let pw: any;   // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    const extra = await import("playwright-extra");
    const stealthModule = await import("puppeteer-extra-plugin-stealth");
    const stealth = typeof stealthModule === "function" ? stealthModule : (stealthModule.default || stealthModule);
    extra.chromium.use(stealth());
    pw = extra;
  } catch {
    try { pw = await import("playwright"); } catch { throw new Error("chua cai playwright (npm i --no-save playwright && npx playwright install --with-deps chromium)"); }
  }

  const browser = await pw.chromium.launch({
    headless: true,
    args: [
      "--disable-blink-features=AutomationControlled",
      "--disable-features=IsolateOrigins,site-per-process",
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--window-size=1920,1080",
    ]
  });

  // Fake Residential IP Generator (dải IP dân cư UK/US)
  const fakeUserIp = `${Math.floor(Math.random() * 40) + 185}.${Math.floor(Math.random() * 200) + 10}.${Math.floor(Math.random() * 200) + 10}.${Math.floor(Math.random() * 200) + 10}`;

  const ctx = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1366, height: 900 },
    locale: "en-GB",
    timezoneId: "Europe/London",
    extraHTTPHeaders: {
      "X-Forwarded-For": fakeUserIp,
      "X-Real-IP": fakeUserIp,
      "CF-Connecting-IP": fakeUserIp,
      "True-Client-IP": fakeUserIp,
      "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8",
      "Sec-Ch-Ua": '"Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"',
      "Sec-Ch-Ua-Mobile": "?0",
      "Sec-Ch-Ua-Platform": '"Windows"',
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-User": "?1",
      "Upgrade-Insecure-Requests": "1"
    }
  });

  // Inject Vân tay phần cứng & Override JavaScript (Hardware Fingerprint Spoofing)
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    (window as any).chrome = { runtime: {}, loadTimes: () => {}, csi: () => {}, app: {} };
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
    Object.defineProperty(navigator, "deviceMemory", { get: () => 8 });
    Object.defineProperty(navigator, "languages", { get: () => ["en-GB", "en-US", "en"] });
    Object.defineProperty(navigator, "plugins", {
      get: () => [{ name: "Chrome PDF Viewer" }, { name: "PDF Viewer" }]
    });

    try {
      const getParameter = WebGLRenderingContext.prototype.getParameter;
      WebGLRenderingContext.prototype.getParameter = function (parameter: number) {
        if (parameter === 37445) return "Google Inc. (NVIDIA)";
        if (parameter === 37446) return "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)";
        return getParameter.apply(this, [parameter]);
      };
    } catch (e) {}
  });

  await ctx.route("**/*", (r: any) => {
    const t = r.request().resourceType(), u = r.request().url();
    return t === "image" || t === "font" || t === "media" || /doubleclick|googlesyndication|google-analytics|googletagmanager|facebook|twitter|t\.co\//.test(u) ? r.abort() : r.continue();
  });
  const T = o.stepTimeoutMs ?? 20000;

  const save = async (page: any, tag: string): Promise<void> => {
    if (!o.debugDir) return;
    mkdirSync(o.debugDir, { recursive: true });
    try { writeFileSync(`${o.debugDir}/oddschecker-${tag}.html`, await page.content()); await page.screenshot({ path: `${o.debugDir}/oddschecker-${tag}.png`, fullPage: false }); } catch { /* bo qua */ }
  };
  const open = async (url: string) => {
    const page = await ctx.newPage();
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    const st = res?.status() ?? 0;
    const head = ((await page.title().catch(() => "")) + " " + (await page.locator("body").innerText({ timeout: 3000 }).catch(() => "")).slice(0, 600));
    if (st === 403 || st === 429 || st === 503 || BLOCK_RE.test(head)) { await save(page, "blocked"); await page.close(); throw new OcBlocked(`oddschecker chan (HTTP ${st}) tai ${url}`); }
    return page;
  };
  const step = async <A>(page: any, name: string, f: () => Promise<A>): Promise<A> => {
    try { return await f(); } catch (e) { await save(page, "fail"); throw new Error(`buoc "${name}" that bai: ${e instanceof Error ? e.message.split("\n")[0] : e}`); }
  };

  return {
    async hubHtml(leaguePath: string): Promise<string> {
      const page = await open(`${OC_BASE}/${leaguePath}`);
      try {
        await page.waitForSelector('a[href*="-v-"]', { timeout: T }).catch(() => undefined);
        return await page.content();
      } finally { await page.close(); }
    },
    async cardsHtml(eventBase: string): Promise<string> {
      const page = await open(`${OC_BASE}/${eventBase}/winner`);
      try {
        const input = page.locator('[data-testid="market-search-input"]');
        await step(page, "tim o Market Search", async () => { await input.scrollIntoViewIfNeeded({ timeout: T }); await input.waitFor({ state: "visible", timeout: T });
          // Island Astro chi "song" khi mat thuoc tinh ssr (trong file luu that: da hydrate = khong con ssr). Go truoc do thi khong kich hoat tim kiem.
          await page.waitForFunction(`(() => { const i = document.querySelector('astro-island[component-export="MarketSearchTableIsland"]'); return !!i && !i.hasAttribute("ssr"); })()`, undefined, { timeout: T }); });
        await page.locator("#onetrust-accept-btn-handler").click({ timeout: 1500 }).catch(() => undefined);   // banner cookie neu co
        await step(page, "go 'Total Cards'", async () => { await input.click({ timeout: T }); await input.fill("Total Cards", { timeout: T }); });
        const found = await page.waitForFunction(`!!(${TOTAL_CARDS_HEADER})`, undefined, { timeout: T }).then(() => true, () => false);
        if (!found) { await save(page, "no-market"); return await page.content(); }   // tran khong co thi truong the: parser se bao ro
        await step(page, "mo Compare All Odds + Show More", async () => {
          for (let i = 0; i < 6; i++) {
            const did = await page.evaluate(`(() => {
              const art = (${TOTAL_CARDS_HEADER}).closest("article"); if (!art) return "none";
              const cmp = art.querySelector('[data-testid="compare-odds"]');
              if (cmp && cmp.getAttribute("aria-expanded") !== "true") { cmp.click(); return "compare"; }
              const more = art.querySelector('[data-testid="show-more-less"]');
              if (more && /show more/i.test(more.textContent)) { more.click(); return "more"; }
              return "done";
            })()`);
            if (did === "done" || did === "none") break;
            await page.waitForTimeout(700);
          }
          await page.waitForFunction(`!!(${TOTAL_CARDS_HEADER}).closest("article")?.querySelector('[data-testid="odds-grid-desktop"] [data-testid="odds-cell"]')`, undefined, { timeout: T });
        });
        await save(page, "ok");
        return await page.content();
      } finally { await page.close(); }
    },
    async close(): Promise<void> { await browser.close(); },
  };
}
