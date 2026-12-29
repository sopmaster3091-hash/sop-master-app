// Buoc ghi xG vao team_xg_history (GD1 doc ra cho CT1-xG va CT5 SP_Edge). Ham thuan + vong lap co the thay nguon/repo de test.
// Quy tac D1: thieu du lieu thi KHONG ghi (khong dien 0, khong dien so thay the).
import type { XgRow } from "../repo.ts";
import { FOTMOB_LEAGUES } from "./xgMatches.ts";

/** Mot tran can lay xG: matchId cua nguon (FotMob), ngay da (UTC, YYYY-MM-DD), ten hai doi (phai ghep duoc voi CLB qua team_aliases). */
export interface XgMatchRef { matchId: string | number; date: string; home: string; away: string; /** Duong dan trang tran tren FotMob (vd /matches/lazio-vs-frosinone/2t636u#5749794); co thi doc xG tu trang thay vi /api/matchDetails (API bi 404/403). */ pageUrl?: string; /** Ma giai noi bo (EPL, SERIE_A...), de gan the phat theo giai. */ league?: string; /** Doi KHONG thuoc 166 CLB: khong ghi dong cho doi nay. */ outside?: "home" | "away" }
/** Dang tra ve cua parseFotmobMatchXgDetails (scripts/step1-fetch-raw-xg-fotmob.ts). */
export interface MatchXg { homeXg: number; awayXg: number; homeSpXg: number; awaySpXg: number }
/** Dong bang team_xg_history (ten cot SQL). */
export interface XgHistoryRow { team: string; match_date: string; opponent: string; xg: number; xga: number; sp_xg: number | null; sp_xga: number | null }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const inRange = (v: number): boolean => Number.isFinite(v) && v >= 0 && v <= 10;   // trung rang buoc check cua bang

/** Mot tran -> 2 dong (moi doi mot dong). xGA cua doi nay = xG cua doi kia; SP_xGA = SP_xG cua doi kia.
 *  Tra [] (khong ghi) khi: ngay/ten sai, so ngoai [0,10], hoac CA HAI xG deu 0 (parse FotMob tra 0/0 khi trang tran khong co thong ke xG).
 *  SP: ca hai SP deu 0 coi nhu KHONG CO shotmap -> sp_xg/sp_xga = null (khong ghi 0 gia). */
export function xgRowsFromMatch(ref: XgMatchRef, d: MatchXg): XgHistoryRow[] {
  const home = ref.home.trim(), away = ref.away.trim();
  if (!DATE.test(ref.date) || !home || !away || home === away) return [];
  if (![d.homeXg, d.awayXg].every(inRange) || (d.homeXg === 0 && d.awayXg === 0)) return [];
  const hasSp = [d.homeSpXg, d.awaySpXg].every(inRange) && !(d.homeSpXg === 0 && d.awaySpXg === 0);
  const r = (n: number) => Math.round(n * 100) / 100;
  const row = (team: string, opp: string, xg: number, xga: number, sp: number, spa: number): XgHistoryRow =>
    ({ team, match_date: ref.date, opponent: opp, xg: r(xg), xga: r(xga), sp_xg: hasSp ? r(sp) : null, sp_xga: hasSp ? r(spa) : null });
  const rows = [row(home, away, d.homeXg, d.awayXg, d.homeSpXg, d.awaySpXg), row(away, home, d.awayXg, d.homeXg, d.awaySpXg, d.homeSpXg)];
  return rows.filter((_, i) => ref.outside !== (i === 0 ? "home" : "away"));
}

/** Tran ngoai 8 giai (cup quoc noi) hoac gap doi ngoai 166 CLB: chi lay xG, khong ghi the phat / phong cach. */
export const xgOnly = (ref: XgMatchRef): boolean => !!ref.outside || !(ref.league! in FOTMOB_LEAGUES);

/** Tran can lay. Tran giai: nhu cu (bo tran da ghi the; co du lieu roi thi chi lay tran tu cutoff). Tran chi-xG: bo tran da co trong team_xg_history;
 *  backfill = true thi lay ca tran cu hon cutoff (nap bu lan dau). */
export function pendingRefs(all: XgMatchRef[], doneCards: Set<string>, xgKeys: Set<string>, o: { cutoff: string; backfill: boolean }): XgMatchRef[] {
  const warm = doneCards.size > 0;
  return all.filter((m) => {
    if (!xgOnly(m)) return !doneCards.has(String(m.matchId)) && (!warm || m.date >= o.cutoff);
    const mine = m.outside === "home" ? m.away : m.home;
    return !xgKeys.has(`${mine}|${m.date}`) && (!warm || o.backfill || m.date >= o.cutoff);
  });
}

/** Dong da co san (file JSON) -> kiem tra; dong sai bi bo va dem lai. */
export function validRows(rows: unknown[]): { ok: XgHistoryRow[]; bad: number } {
  const ok: XgHistoryRow[] = []; let bad = 0;
  for (const x of rows) {
    const r = x as Partial<XgHistoryRow> | null;
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const spx = n(r?.sp_xg), spa = n(r?.sp_xga);
    const good = !!r && typeof r.team === "string" && r.team.trim() && typeof r.opponent === "string" && r.opponent.trim() && r.team !== r.opponent
      && typeof r.match_date === "string" && DATE.test(r.match_date) && inRange(Number(r.xg)) && inRange(Number(r.xga))
      && (spx === null) === (spa === null) && (spx === null || (inRange(spx) && inRange(spa as number)));
    if (!good) { bad++; continue; }
    ok.push({ team: r!.team!.trim(), match_date: r!.match_date!, opponent: r!.opponent!.trim(), xg: Number(r!.xg), xga: Number(r!.xga), sp_xg: spx, sp_xga: spa });
  }
  return { ok, bad };
}

export interface IngestReport { requested: number; fetched: number; rowsWritten: number; skipped: { matchId: string; reason: string }[]; stoppedEarly: string | null }
export interface IngestOpts { delayMs?: number; maxConsecutiveFailures?: number; batch?: number; sleep?: (ms: number) => Promise<void> }
type XgSink = { upsertXgHistory?(rows: Record<string, unknown>[]): Promise<void> };

/** Lay xG tung tran qua fetchDetail (vd fetchSingleMatchDetails cua FotMob), ghi bang upsert (chay lai khong nhan doi).
 *  Lien tiep `maxConsecutiveFailures` lan loi/thieu (thuong la bi chan) thi dung han, phan da lay van duoc ghi. */
export async function ingestXg(repo: XgSink, matches: XgMatchRef[], fetchDetail: (id: string | number, ref: XgMatchRef) => Promise<MatchXg | null>, o: IngestOpts = {}): Promise<IngestReport> {
  if (!repo.upsertXgHistory) throw new Error("repo khong ho tro upsertXgHistory");
  const { delayMs = 300, maxConsecutiveFailures = 5, batch = 200, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) } = o;
  const rep: IngestReport = { requested: matches.length, fetched: 0, rowsWritten: 0, skipped: [], stoppedEarly: null };
  const rows: XgHistoryRow[] = [];
  let fails = 0;
  for (const m of matches) {
    let d: MatchXg | null = null, why = "";
    try { d = await fetchDetail(m.matchId, m); if (!d) why = "nguon khong tra du lieu (HTTP loi/bi chan/tran chua co xG)"; } catch (e) { why = String(e); }
    const mine = d ? xgRowsFromMatch(m, d) : [];
    if (mine.length === 0) {
      rep.skipped.push({ matchId: String(m.matchId), reason: why || "khong co xG hop le (0/0, ngoai [0,10], ngay/ten sai)" });
      if (!d && ++fails >= maxConsecutiveFailures) { rep.stoppedEarly = `${fails} tran lien tiep khong lay duoc: nhieu kha nang bi chan (WAF)`; break; }
    } else { fails = 0; rep.fetched++; rows.push(...mine); }
    await sleep(delayMs);
  }
  for (let i = 0; i < rows.length; i += batch) { await repo.upsertXgHistory(rows.slice(i, i + batch) as unknown as Record<string, unknown>[]); rep.rowsWritten += Math.min(batch, rows.length - i); }
  return rep;
}

export type { XgRow };
