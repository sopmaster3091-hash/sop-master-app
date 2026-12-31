// Hoc lieu: cham MOI keo du chuan luc chot (ke ca keo khong vao Tang 1/2) voi ket qua that, de danh gia cach chon va mo hinh.
import { assignTiers } from "../../engine/tiers.ts";
import type { Candidate } from "../../engine/tiers.ts";
import { tierStakes } from "../../engine/bankroll.ts";
import { supabaseAuthHeaders } from "../keys.ts";
import { actualsOf, settlePick } from "./settlement.ts";

export interface LockLite { match_id: string; tier1_market_code: string | null; tier2_market_code: string | null; qualified?: any[] | null; cands?: any[] | null;
  smart_money?: any; market_money?: any; exclude_backs?: any; demote_backs?: any; model_source?: any }
export interface AuditLite { match_id: string; ft_score_actual: string | null; audit_payload: unknown }

const codeOf = (c: any): string => c.code ?? `${c.market}_${c.selection}${c.line === null || c.line === undefined ? "" : `_${c.line}`}`;
const unit = (r: string | null, odds: number): number => (r === "WIN" ? odds - 1 : r === "HALF_WIN" ? (odds - 1) / 2 : r === "LOSE" ? -1 : r === "HALF_LOSE" ? -0.5 : 0);

/** Keo du chuan cua mot tran (tinh lai tu cands va tin hieu da luu), gom ca keo bi bo loc dong tien chan (blocked). */
export function qualifiedOf(l: LockLite): any[] {
  const run = (money: boolean): any[] => assignTiers((l.cands ?? []) as Candidate[], { lineupVerified: true, xgSource: l.model_source ?? null, excludeBacks: l.exclude_backs ?? [], demoteBacks: l.demote_backs ?? [],
    smartMoney: money ? l.smart_money ?? null : null, marketMoney: money ? l.market_money ?? null : null, stakes: tierStakes(0) }).qualified;
  const passed = l.qualified ?? run(true), have = new Set(passed.map(codeOf));
  return [...passed, ...run(false).filter((c) => !have.has(codeOf(c))).map((c) => ({ ...c, blocked: true }))];
}

export function gradeAll(locks: LockLite[], audits: AuditLite[]) {
  const byId = new Map(audits.map((a) => [a.match_id, a]));
  const groups = new Map<string, { group: string; win: number; lose: number; pnl: number }>();
  const matches: { match_id: string; ft: string; picks: any[] }[] = [];
  for (const l of [...locks].sort((a, b) => b.match_id.localeCompare(a.match_id))) {
    const a = byId.get(l.match_id), sc = /^(\d+)-(\d+)/.exec(String(a?.ft_score_actual ?? ""));
    if (!a || !sc) continue;
    const act = actualsOf(a.audit_payload);
    // Keo da vao tang luon duoc cham, ke ca khi bo loc hien tai khong con tinh no la du chuan.
    const list = [...qualifiedOf(l)];
    for (const code of [l.tier1_market_code, l.tier2_market_code]) {
      const c = code && !list.some((x) => codeOf(x) === code) ? (l.cands ?? []).find((x) => codeOf(x) === code) : null;
      if (c) list.push(c);
    }
    const picks = list.map((c) => {
      const code = codeOf(c), tier = code === l.tier1_market_code ? 1 : code === l.tier2_market_code ? 2 : null;
      const result = settlePick(c.market, c.selection, c.line, Number(sc[1]), Number(sc[2]), act);
      return { code, market: c.market as string, odds: c.odds as number, edge: c.edge as number, pModel: c.pModel, pMarket: c.pMarket, tier, blocked: !tier && !!c.blocked, result };
    });
    if (!picks.length) continue;
    matches.push({ match_id: l.match_id, ft: sc[0], picks });
    for (const p of picks) {
      if (!p.result) continue;
      const kind = p.market.startsWith("CORNER") ? "Góc" : p.market.startsWith("CARD") ? "Thẻ" : p.market === "AH" ? "Chấp" : p.market === "OU" ? "Tài/Xỉu" : "1X2";
      for (const group of [p.tier ? "Được chọn" : p.blocked ? "Bị dòng tiền chặn" : "Không chọn", kind, p.edge >= 0.03 ? "Edge từ 3%" : "Edge 2–3%"]) {
        const g = groups.get(group) ?? { group, win: 0, lose: 0, pnl: 0 };
        if (p.result === "WIN" || p.result === "HALF_WIN") g.win++;
        if (p.result === "LOSE" || p.result === "HALF_LOSE") g.lose++;
        g.pnl += unit(p.result, p.odds);
        groups.set(group, g);
      }
    }
  }
  return { matches, summary: [...groups.values()] };
}

export async function loadHocLieu(url: string, key: string, fetchImpl: typeof fetch = fetch.bind(globalThis)) {
  const get = async <T>(table: string, q: Record<string, string>): Promise<T[]> => {
    const out: T[] = [];
    for (let offset = 0; offset < 5000; offset += 500) {
      const r = await fetchImpl(`${url.replace(/\/$/, "")}/rest/v1/${table}?${new URLSearchParams({ ...q, order: "match_id.desc", limit: "500", offset: String(offset) })}`, { headers: supabaseAuthHeaders(key) });
      if (!r.ok) throw new Error(`${table} ${r.status}`);
      const rows = (await r.json()) as T[];
      out.push(...rows);
      if (rows.length < 500) break;
    }
    return out;
  };
  const fields = ["qualified", "cands", "smart_money", "market_money", "exclude_backs", "demote_backs", "model_source"].map((k) => `${k}:lockin_payload->${k}`);
  const [locks, audits] = await Promise.all([
    get<LockLite>("lockin_executions", { select: ["match_id", "tier1_market_code", "tier2_market_code", ...fields].join(",") }),
    get<AuditLite>("closed_loop_audits", { select: "match_id,ft_score_actual,audit_payload", ft_score_actual: "not.is.null" }),
  ]);
  return gradeAll(locks, audits);
}

export const hocLieuText = (h: ReturnType<typeof gradeAll>): string =>
  ["HỌC LIỆU CỘNG DỒN - mỗi kèo 1 đơn vị", ...h.summary.map((g) => `${g.group}: ${g.win} thắng, ${g.lose} thua, ${g.pnl.toFixed(2)}`)].join("\n");

const MARK: Record<string, string> = { WIN: "✅ thắng", HALF_WIN: "✅ thắng nửa", PUSH: "➖ hòa", HALF_LOSE: "❌ thua nửa", LOSE: "❌ thua" };
/** Mail hang ngay: tung keo du chuan cua ngay do, roi bang cong don. null = ngay do chua co tran nao duoc cham. */
export function dailyText(h: ReturnType<typeof gradeAll>, date: string): string | null {
  const day = h.matches.filter((m) => m.match_id.startsWith(`${date}_`));
  if (!day.length) return null;
  const lines = day.flatMap((m) => ["", `${m.match_id.split("_").slice(2).join(" - ")} (${m.ft})`, ...m.picks.map((p) =>
    `  ${p.result ? MARK[p.result] : "⏳ chờ số liệu"} | ${p.code} @${p.odds} | Edge ${(p.edge * 100).toFixed(1)}% | ${p.tier ? `Tầng ${p.tier}` : p.blocked ? "bị dòng tiền chặn" : "không chọn"}`)]);
  return [`KÈO ĐỦ CHUẨN NGÀY ${date}`, ...lines, "", hocLieuText(h)].join("\n");
}
