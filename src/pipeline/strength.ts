// Suc manh doi bong theo BAN THANG (thay xG khi chua co nguon xG). Quyet dinh 15.3E + muc 8 (xG thay bang ban thang).
import { DC_RHO, XG_MAX_GAMES, clamp, homeAdvantage, lambdaFrom, opponentFactorByElo, outcome1x2, scoreMatrix, spAdjust, xgWeighted } from "../../engine/index.ts";
import type { FixtureRow } from "../repo.ts";

export interface TeamGame { gf: number; ga: number; oppId: string; kickoff: string }
export const MIN_GAMES = 6;
export const MAX_GAMES = XG_MAX_GAMES;

export function gamesByTeam(rows: FixtureRow[]): Map<string, TeamGame[]> {
  const m = new Map<string, TeamGame[]>();
  const sorted = [...rows].sort((a, b) => b.kickoff_utc.localeCompare(a.kickoff_utc)); // moi nhat truoc
  for (const r of sorted) {
    if (!r.home_club_id || !r.away_club_id || r.goals_home == null || r.goals_away == null) continue;
    const add = (id: string, gf: number, ga: number, opp: string) => {
      const l = m.get(id) ?? [];
      l.push({ gf, ga, oppId: opp, kickoff: r.kickoff_utc });
      m.set(id, l);
    };
    add(r.home_club_id, r.goals_home, r.goals_away, r.away_club_id);
    add(r.away_club_id, r.goals_away, r.goals_home, r.home_club_id);
  }
  return m;
}

export interface LeagueStats { avgGoals: number; homeAvg: number; awayAvg: number; matches: number }
export function leagueStats(rows: FixtureRow[]): LeagueStats | null {
  const ok = rows.filter((r) => r.goals_home != null && r.goals_away != null);
  if (ok.length === 0) return null;
  const home = ok.reduce((s, r) => s + (r.goals_home as number), 0) / ok.length;
  const away = ok.reduce((s, r) => s + (r.goals_away as number), 0) / ok.length;
  return { avgGoals: (home + away) / 2, homeAvg: home, awayAvg: away, matches: ok.length };
}

export function seasonAverages(games: Map<string, TeamGame[]>): Map<string, { gf: number; ga: number; n: number }> {
  const out = new Map<string, { gf: number; ga: number; n: number }>();
  for (const [id, g] of games) {
    const n = g.length;
    out.set(id, { gf: g.reduce((s, x) => s + x.gf, 0) / n, ga: g.reduce((s, x) => s + x.ga, 0) / n, n });
  }
  return out;
}

export interface Strength { attack: number; defence: number; n: number }

/** Ban thang da hieu chinh theo doi thu, roi trong so theo tung tran (5 tran gan nhat 0.10, 5 tran cu hon 0.06). */
export function teamStrength(
  teamId: string,
  games: Map<string, TeamGame[]>,
  avgs: Map<string, { gf: number; ga: number; n: number }>,
  L: number,
  minGames = MIN_GAMES,
): Strength | null {
  const g = (games.get(teamId) ?? []).slice(0, MAX_GAMES);
  if (g.length < minGames) return null;
  const att: number[] = [];
  const def: number[] = [];
  for (const x of g) {
    const opp = avgs.get(x.oppId);
    const fA = opp ? clamp(L / Math.max(0.2, opp.ga), 0.75, 1.3) : 1;
    const fD = opp ? clamp(L / Math.max(0.2, opp.gf), 0.75, 1.3) : 1;
    att.push(x.gf * fA);
    def.push(x.ga * fD);
  }
  return { attack: xgWeighted(att), defence: xgWeighted(def), n: g.length };
}

/** Dieu chinh ngu canh cho lambda: CT3 (he so nhan H2H) va CT5 (SP_Edge cong thang vao xG, kep +-0.25). */
export interface MatchContext {
  h2h?: { home: number; away: number } | null;
  spEdge?: number | null;
  /** Co du xG cho CA HAI doi thi thay ban thang bang xG; thieu mot ben thi giu ban thang. */
  xg?: { home: XgGame[]; away: XgGame[]; all?: XgGame[] } | null;
  /** Moc Elo = trung binh Elo hai doi cua tran sap da. Co thi doi thu KHONG cung giai (cup, chau Au...) duoc hieu chinh theo Elo, khong thi he so = 1. */
  eloRef?: number;
}
/** xG cua mot doi trong mot tran (tu CSV), da ghep ma CLB. */
export interface XgGame { teamId: string; oppId: string | null; date: string; xg: number; xga: number; spXg: number | null; spXga: number | null; opponent?: string; /** Elo doi thu (that hoac uoc luong theo hang); null/thieu = khong hieu chinh. */ oppElo?: number | null }

/** 10 tran gan nhat TRUOC ngay da (khong ro ri du lieu), moi nhat truoc. */
export function lastXg(rows: XgGame[], teamId: string, kickoffUtc: string): XgGame[] {
  return rows.filter((r) => r.teamId === teamId && r.date < kickoffUtc.slice(0, 10)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_GAMES);
}

/** TB xG cua giai va TB xG ghi/thung tung doi, chi tinh tran giua hai CLB cung giai, truoc ngay da. null neu khong co tran nao. */
export function xgLeague(rows: XgGame[], games: LeagueModel["games"], beforeDate: string): { L: number; avgs: LeagueModel["avgs"] } | null {
  const ok = rows.filter((r) => r.date < beforeDate && games.has(r.teamId) && r.oppId !== null && games.has(r.oppId));
  if (!ok.length) return null;
  const sum = new Map<string, { gf: number; ga: number; n: number }>();
  for (const r of ok) {
    const s = sum.get(r.teamId) ?? { gf: 0, ga: 0, n: 0 };
    sum.set(r.teamId, { gf: s.gf + r.xg, ga: s.ga + r.xga, n: s.n + 1 });
  }
  for (const [id, s] of sum) sum.set(id, { gf: s.gf / s.n, ga: s.ga / s.n, n: s.n });
  return { L: ok.reduce((t, r) => t + r.xg, 0) / ok.length, avgs: sum };
}

/** CT1 tren xG that. Doi thu cung giai: hieu chinh theo xG (avgs va L deu la xG). Doi thu KHONG cung giai (cup, chau Au): neu co eloRef va oppElo thi
 *  hieu chinh theo Elo (doi thu yeu hon moc -> xG ghi duoc giam, xGA thung luoi tang; manh hon thi nguoc lai); khong thi he so = 1. */
export function xgStrength(g: XgGame[], avgs: LeagueModel["avgs"], L: number, minGames = MIN_GAMES, eloRef?: number): Strength | null {
  if (g.length < minGames) return null;
  const f = (v: number | undefined) => (v === undefined ? 1 : clamp(L / Math.max(0.2, v), 0.75, 1.3));
  const att = (x: XgGame): number => { const o = avgs.get(x.oppId ?? ""); return o ? f(o.ga) : eloRef !== undefined && x.oppElo != null ? opponentFactorByElo(x.oppElo, eloRef) : 1; };
  const def = (x: XgGame): number => { const o = avgs.get(x.oppId ?? ""); return o ? f(o.gf) : eloRef !== undefined && x.oppElo != null ? opponentFactorByElo(eloRef, x.oppElo) : 1; };
  return { attack: xgWeighted(g.map((x) => x.xg * att(x))), defence: xgWeighted(g.map((x) => x.xga * def(x))), n: g.length };
}

/** CT5: SP_xG / SP_xGA trong so thoi gian; can du so tran co ca hai cot. */
export function xgSetPiece(g: XgGame[], minGames = MIN_GAMES): { att: number; xga: number } | null {
  const ok = g.filter((x) => x.spXg !== null && x.spXga !== null);
  return ok.length < minGames ? null : { att: xgWeighted(ok.map((x) => x.spXg!)), xga: xgWeighted(ok.map((x) => x.spXga!)) };
}

export interface Prediction {
  lambdaHome: number; lambdaAway: number;
  /** Cac dieu chinh da ap dung (de ghi payload): he so H2H, SP cong them. */
  adj?: { h2hHome: number; h2hAway: number; spHome: number; spAway: number };
  homePct: number; drawPct: number; awayPct: number;   // phan tram, tong dung 100.0
  nHome: number; nAway: number;
  source: "xg_manual" | "goals_based";
}

export interface LeagueModel { ls: LeagueStats; games: Map<string, TeamGame[]>; avgs: Map<string, { gf: number; ga: number; n: number }> }

/** Tinh mot lan cho ca giai, dung lai cho moi tran (tiet kiem CPU o Worker). */
export function buildLeagueModel(leagueRows: FixtureRow[]): LeagueModel | null {
  const ls = leagueStats(leagueRows);
  if (!ls) return null;
  const games = gamesByTeam(leagueRows);
  return { ls, games, avgs: seasonAverages(games) };
}

export function predictMatch(homeId: string, awayId: string, leagueRows: FixtureRow[], minGames = MIN_GAMES): Prediction | null {
  const model = buildLeagueModel(leagueRows);
  return model ? predictWithModel(model, homeId, awayId, minGames) : null;
}

export function predictWithModel(model: LeagueModel, homeId: string, awayId: string, minGames = MIN_GAMES, ctx?: MatchContext, beforeDate = "9999-12-31"): Prediction | null {
  const { ls, games, avgs } = model;
  const lx = ctx?.xg ? xgLeague(ctx.xg.all ?? [...ctx.xg.home, ...ctx.xg.away], games, beforeDate) : null;
  const xgL = lx?.L ?? ls.avgGoals;
  const xh = ctx?.xg ? xgStrength(ctx.xg.home, lx?.avgs ?? new Map(), xgL, minGames, ctx.eloRef) : null;
  const xa = ctx?.xg ? xgStrength(ctx.xg.away, lx?.avgs ?? new Map(), xgL, minGames, ctx.eloRef) : null;
  const useXg = !!(xh && xa);
  const h = useXg ? xh : teamStrength(homeId, games, avgs, ls.avgGoals, minGames);
  const a = useXg ? xa : teamStrength(awayId, games, avgs, ls.avgGoals, minGames);
  return h && a ? combine(h, a, ls, ctx, useXg, xgL) : null;
}

/** CT1+CT2 -> lambda, ap CT3 (H2H) va CT5 (SP_Edge), roi Poisson Dixon-Coles. useXg: h/a la xG that -> so chia la TB xG cua giai (xgL). */
export function combine(h: { attack: number; defence: number; n: number }, a: { attack: number; defence: number; n: number }, ls: LeagueStats, ctx?: MatchContext, useXg = false, xgL = ls.avgGoals): Prediction {
  // CT2: loi the san theo so lieu tung giai (chia doi: nha x can, khach / can). Bang xG khong co cot san nen dung ti le ban nha/khach.
  const ha = Math.sqrt(homeAdvantage(ls.homeAvg, ls.awayAvg));
  const L = useXg ? xgL : ls.avgGoals;
  const fh = ctx?.h2h?.home ?? 1, fa = ctx?.h2h?.away ?? 1;
  const sp = ctx?.spEdge != null ? spAdjust(ctx.spEdge) : { home: 0, away: 0 };
  const lh = clamp(lambdaFrom(h.attack, a.defence, L, [ha, fh], sp.home), 0.2, 4);
  const la = clamp(lambdaFrom(a.attack, h.defence, L, [1 / ha, fa], sp.away), 0.2, 4);
  const o = outcome1x2(scoreMatrix(lh, la, 10, DC_RHO));
  const home = Math.round(o.home * 1000) / 10;
  const away = Math.round(o.away * 1000) / 10;
  const draw = Math.round((100 - home - away) * 10) / 10; // dam bao tong 100.0
  return { adj: { h2hHome: fh, h2hAway: fa, spHome: sp.home, spAway: sp.away }, lambdaHome: Math.round(lh * 100) / 100, lambdaAway: Math.round(la * 100) / 100, homePct: home, drawPct: draw, awayPct: away, nHome: h.n, nAway: a.n, source: useXg ? "xg_manual" : "goals_based" };
}
