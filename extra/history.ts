// GD1 (goc + the): lich su goc tung doi va ky vong goc/the moi tran. Nguon goc: football-data.co.uk (cot HC/AC), cung file CSV da dung cho CCRI.
// Quy tac D1 cua du an: thieu du lieu thi tra null kem ly do, khong dien thay.
import { parseCsv, parseFdDate } from "../src/providers/footballDataCsv.ts";
import type { FdMatch } from "../src/providers/footballDataCsv.ts";
import type { CardStats } from "../src/pipeline/cardRisk.ts";
import { expectedCardSplit, expectedCorners } from "./cornersCards.ts";
import { xgWeighted, XG_MAX_GAMES } from "../engine/xg.ts";

export interface FdCornerMatch { date: string; home: string; away: string; hc: number | null; ac: number | null; fthg?: number | null; ftag?: number | null }
const intOrNull = (s: string | undefined): number | null => (s !== undefined && /^\d+$/.test(s.trim()) ? Number(s) : null);

export function parseFdCornerCsv(text: string): FdCornerMatch[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const h = rows[0].map((x) => x.trim()), ix = (n: string) => h.indexOf(n);
  const [iD, iH, iA, iHC, iAC] = [ix("Date"), ix("HomeTeam"), ix("AwayTeam"), ix("HC"), ix("AC")];
  const iHG = ix("FTHG"), iAG = ix("FTAG");
  if (iD < 0 || iH < 0 || iA < 0 || iHC < 0 || iAC < 0) return [];
  const out: FdCornerMatch[] = [];
  for (const r of rows.slice(1)) {
    const date = parseFdDate(r[iD] ?? "");
    if (!date || !r[iH]?.trim() || !r[iA]?.trim()) continue;
    out.push({ date, home: r[iH].trim(), away: r[iA].trim(), hc: intOrNull(r[iHC]), ac: intOrNull(r[iAC]), fthg: intOrNull(r[iHG]), ftag: intOrNull(r[iAG]) });
  }
  return out;
}

/** Dong bang team_corner_history (xem supabase/migrations). Moi tran 2 dong. */
export interface CornerRow { team: string; match_date: string; opponent: string; corners_for: number; corners_against: number; is_home?: boolean; goals_for?: number | null; goals_against?: number | null }
export function cornerRowsFromMatch(m: FdCornerMatch, resolve: (name: string) => string | null): CornerRow[] {
  const h = resolve(m.home), a = resolve(m.away);
  if (!h || !a || h === a || m.hc === null || m.ac === null || m.hc > 40 || m.ac > 40) return [];
  return [
    { team: h, match_date: m.date, opponent: a, corners_for: m.hc, corners_against: m.ac, is_home: true, goals_for: m.fthg ?? null, goals_against: m.ftag ?? null },
    { team: a, match_date: m.date, opponent: h, corners_for: m.ac, corners_against: m.hc, is_home: false, goals_for: m.ftag ?? null, goals_against: m.fthg ?? null },
  ];
}

export interface CornerStats { of(team: string): { for: number; against: number; games: number } | null }
/** Goc thuong / bi thuong theo time-decay giong CT1 (engine/xg.ts xgWeighted): 10 tran gan nhat, 5 tran moi nhat moi tran w = 0.10, 5 tran cu hon moi tran w = 0.06,
 *  thieu tran thi chuan hoa lai; duoi minGames thi null. KHONG con la trung binh cong (tran moi nhat nang hon tran cu). */
export function buildCornerStats(rows: CornerRow[], asOf: Date, o: { games?: number; minGames?: number } = {}): CornerStats {
  const { games = XG_MAX_GAMES, minGames = 5 } = o;
  const cutoff = asOf.toISOString().slice(0, 10);
  const by = new Map<string, CornerRow[]>();
  for (const r of rows) if (r.match_date < cutoff) { const a = by.get(r.team) ?? []; a.push(r); by.set(r.team, a); }
  return {
    of(team) {
      const a = (by.get(team) ?? []).sort((x, y) => y.match_date.localeCompare(x.match_date)).slice(0, games);   // moi nhat truoc
      if (a.length < minGames) return null;
      return { for: xgWeighted(a.map((x) => x.corners_for)), against: xgWeighted(a.map((x) => x.corners_against)), games: a.length };
    },
  };
}

/** Trung binh tong pham loi hai doi moi tran cua giai (mau so he so pham loi trong expectedCards). null neu < minRows tran. */
export function leagueAvgTotalFouls(rows: FdMatch[], asOf: Date, minRows = 20): number | null {
  const cutoff = asOf.toISOString().slice(0, 10);
  const r = rows.filter((x) => x.date < cutoff && x.hf !== null && x.af !== null);
  return r.length < minRows ? null : r.reduce((s, x) => s + x.hf! + x.af!, 0) / r.length;
}

export interface BaselineExtraInput {
  homeId: string; awayId: string; corners: CornerStats; cards: CardStats; refereeName: string | null;
  leagueAvgTotalFouls: number | null; tension?: number; cornerHomeFactor?: number; cornerAwayFactor?: number;
}
export interface BaselineExtra { corners: { home: number; away: number } | null; cards: { home: number; away: number; total: number } | null; why: string[] }

export function baselineExtra(i: BaselineExtraInput): BaselineExtra {
  const why: string[] = [];
  let corners: BaselineExtra["corners"] = null, cards: BaselineExtra["cards"] = null;
  const h = i.corners.of(i.homeId), a = i.corners.of(i.awayId);
  if (!h) why.push(`thieu lich su goc: ${i.homeId}`);
  if (!a) why.push(`thieu lich su goc: ${i.awayId}`);
  if (h && a) corners = expectedCorners({ homeFor: h.for, homeAgainst: h.against, awayFor: a.for, awayAgainst: a.against }, i.cornerHomeFactor ?? 1, i.cornerAwayFactor ?? 1);

  const ref = i.refereeName ? i.cards.referee(i.refereeName) : null;
  const fh = i.cards.fouls(i.homeId), fa = i.cards.fouls(i.awayId);
  if (!i.refereeName) why.push("chua biet trong tai");
  else if (!ref) why.push(`trong tai ${i.refereeName}: chua du tran de tinh the`);
  if (!fh) why.push(`thieu pham loi: ${i.homeId}`);
  if (!fa) why.push(`thieu pham loi: ${i.awayId}`);
  if (i.leagueAvgTotalFouls === null) why.push("thieu trung binh pham loi cua giai");
  if (ref && fh && fa && i.leagueAvgTotalFouls !== null) {
    cards = expectedCardSplit({ yellowRefAvg: ref.yellow, redRefAvg: ref.red, totalFouls: fh.avg + fa.avg, leagueAvgTotalFouls: i.leagueAvgTotalFouls, tension: i.tension, homeShare: fh.avg / (fh.avg + fa.avg) });
  }
  return { corners, cards, why };
}
