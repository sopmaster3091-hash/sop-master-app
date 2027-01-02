// Bao cao lai/lo hang tuan gui mail (buoc "Gui mail" trong van-hanh.yml).
// Gui thu Sau 07:00 GMT+7, tong ket tu 07:00 thu Sau truoc. Coin mo phong, khong phai cuoc that.

export interface AuditRow {
  tier1_result_pnl: number | null; tier2_result_pnl: number | null; tier3_result_pnl: number | null; tier4_result_pnl: number | null;
  net_pnl_coin: number | null; ft_score_actual?: string | null;
  tier4_score_result_pnl?: number | null;   // ky so Tang 4 (don le); da nam trong net_pnl_coin
}
export interface TierSum { n: number; win: number; loss: number; push: number; pnl: number }
export interface Summary { matches: number; net: number; tiers: [TierSum, TierSum, TierSum, TierSum]; score: TierSum }

const DAY = 86400000, GMT7 = 7 * 3600000;
const ymd = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const dm = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export interface TicketRow { ticket_id: string; tier: number; result_pnl: number | string | null }

/** Tuan bao cao: tu 07:00 thu Sau tuan truoc den truoc 07:00 thu Sau gan nhat (GMT+7), tinh theo gio bong lan.
 *  07:00 GMT+7 thu Sau = 00:00 UTC thu Sau. Chay tay giua tuan thi lay tuan tron gan nhat. to khong tinh. */
export function weekWindow(now: Date): { fromUtc: string; toUtc: string; fromDay: string; toDay: string; label: string } {
  const anchor = Date.parse("2026-01-02T00:00:00Z");   // mot thu Sau 00:00 UTC
  const to = anchor + Math.floor((now.getTime() - anchor) / (7 * DAY)) * 7 * DAY, from = to - 7 * DAY;
  const fromDay = ymd(from + GMT7), toDay = ymd(to + GMT7);
  return { fromUtc: new Date(from).toISOString(), toUtc: new Date(to).toISOString(), fromDay, toDay, label: `07:00 ${dm(fromDay)} – 07:00 ${dm(toDay)}/${toDay.slice(0, 4)}` };
}

/** Tuan DANG CHAY (cho o tong ket tren giao dien): tu 07:00 thu Sau gan nhat den 07:00 thu Sau ke tiep, cung moc gio voi mail. Khi tuan ket thuc, con so nay bang con so trong mail. */
export function currentWeekWindow(now: Date): { fromUtc: string; toUtc: string; label: string } {
  const anchor = Date.parse("2026-01-02T00:00:00Z");
  const from = anchor + Math.floor((now.getTime() - anchor) / (7 * DAY)) * 7 * DAY, to = from + 7 * DAY;
  const f = ymd(from + GMT7), t = ymd(to + GMT7);
  return { fromUtc: new Date(from).toISOString(), toUtc: new Date(to).toISOString(), label: `${dm(f)}–${dm(t)}` };
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** `tickets` (neu co): Tang 3/4 dem theo VE xien, khong theo tran co chan xien. Tien van cong tu bang kiem toan. */
export function summarize(rows: AuditRow[], tickets?: TicketRow[]): Summary {
  const tiers = [0, 1, 2, 3].map(() => ({ n: 0, win: 0, loss: 0, push: 0, pnl: 0 })) as Summary["tiers"];
  const score: TierSum = { n: 0, win: 0, loss: 0, push: 0, pnl: 0 };
  let net = 0, matches = 0;
  for (const r of rows) {
    matches++;
    net += num(r.net_pnl_coin) ?? 0;
    [r.tier1_result_pnl, r.tier2_result_pnl, r.tier3_result_pnl, r.tier4_result_pnl].forEach((raw, i) => {
      const p = num(raw);
      if (p === null) return;
      const t = tiers[i]; t.n++; t.pnl += p;
      if (p > 0) t.win++; else if (p < 0) t.loss++; else t.push++;
    });
    const sp = num(r.tier4_score_result_pnl);
    if (sp !== null) { score.n++; score.pnl += sp; if (sp > 0) score.win++; else if (sp < 0) score.loss++; else score.push++; }
  }
  if (tickets) for (const i of [2, 3]) {
    const t = tiers[i]; t.n = t.win = t.loss = t.push = 0;
    for (const k of tickets) {
      const p = num(k.result_pnl);
      if (Number(k.tier) !== i + 1 || p === null) continue;
      t.n++;
      if (p > 0) t.win++; else if (p < 0) t.loss++; else t.push++;
    }
  }
  return { matches, net, tiers, score };
}

const sign = (x: number): string => (x > 0 ? "+" : "") + (Math.abs(x) < 0.005 ? "0.00" : x.toFixed(2));
const NAMES = ["Tầng 1", "Tầng 2", "Tầng 3 (xiên)", "Tầng 4"];

export function formatReport(week: Summary, season: Summary, label: string): string {
  const head = `📊 SOP Master – Lãi/lỗ tuần ${label}`;
  const foot = `Lũy kế mùa: ${sign(season.net)} coin (${season.matches} trận)\nCoin mô phỏng, chỉ là dự đoán, không nhận cược thật.`;
  if (week.matches === 0) return `${head}\nTuần này chưa có trận nào được kiểm toán.\n${foot}`;
  const lines = week.tiers.map((t, i) => t.n === 0 ? `• ${NAMES[i]}: không có kèo` : `• ${NAMES[i]}: ${t.n} ${i >= 2 ? "vé" : "kèo"} (${t.win} thắng, ${t.loss} thua${t.push ? `, ${t.push} hòa` : ""}) ${sign(t.pnl)}`);
  const s = week.score;
  lines.push(s.n === 0 ? "• Tỷ số (Tầng 4): không có kèo" : `• Tỷ số (Tầng 4, đơn lẻ): ${s.n} kèo (${s.win} trúng, ${s.loss} trượt${s.push ? `, ${s.push} hòa` : ""}) ${sign(s.pnl)}`);
  return [head, `Tổng: ${sign(week.net)} coin (${week.matches} trận kiểm toán, đã gồm kèo tỷ số)`, ...lines, foot].join("\n");
}
