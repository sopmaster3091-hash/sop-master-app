// Moneyway Betfair tu arbworld.net (1X2 va Tai/Xiu 2.5). Doc theo VAN BAN tung dong <tr>: "... Nha — Khach gia p%£tien ... £tong".
// CHUA kiem tren HTML that: khong doc duoc thi tra rong va ghi log, khong doan.
export const ARB_PAGES = { x12: "https://arbworld.net/moneyway/football/1x2", ou25: "https://arbworld.net/moneyway/football/over-under-2-5", cs: "https://arbworld.net/moneyway/football/correct-score" };
/** Thu tu cot cua trang ty so: 16 ty so roi "ty so khac" nha thang / khach thang / hoa. */
export const CS_COLUMNS = ["0-0", "0-1", "0-2", "0-3", "1-0", "1-1", "1-2", "1-3", "2-0", "2-1", "2-2", "2-3", "3-0", "3-1", "3-2", "3-3", "OHW", "OAW", "OD"];
export interface ArbRow { left: string; right: string; odds: number[]; pct: number[]; total: number }
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(fc|afc|cf)\b/g, "").replace(/\s+/g, " ").trim();

export function parseArbworld(html: string, outcomes: number): ArbRow[] {
  const out: ArbRow[] = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const text = tr.replace(/<[^>]+>/g, " ").replace(/&pound;|&#163;/g, "£").replace(/&mdash;|&#8212;/g, "—").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    const cells = [...text.matchAll(/(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*%\s*£\s*[\d,]+/g)];
    const dash = text.indexOf("—");
    if (cells.length !== outcomes || dash < 0 || cells[0].index! <= dash) continue;
    const pct = cells.map((c) => Number(c[2]) / 100);
    if (Math.abs(pct.reduce((a, b) => a + b, 0) - 1) > 0.02) continue;
    const tail = text.slice(cells[outcomes - 1].index! + cells[outcomes - 1][0].length);
    const total = Number(/£\s*([\d,]+)/.exec(tail)?.[1]?.replace(/,/g, "") ?? NaN);
    if (!Number.isFinite(total)) continue;
    out.push({ left: fold(text.slice(0, dash)), right: fold(text.slice(dash + 1, cells[0].index!)), odds: cells.map((c) => Number(c[1])), pct, total });
  }
  return out;
}
/** Ghep dong voi tran: phan truoc "—" KET THUC bang ten doi nha, phan sau BAT DAU bang ten doi khach; phai duy nhat. */
export function findArbRow(rows: ArbRow[], home: string[], away: string[]): ArbRow | null {
  const hit = rows.filter((r) => home.some((h) => fold(h) && ` ${r.left}`.endsWith(` ${fold(h)}`)) && away.some((a) => fold(a) && `${r.right} `.startsWith(`${fold(a)} `)));
  return hit.length === 1 ? hit[0] : null;
}
