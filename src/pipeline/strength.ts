// Suc manh doi bong theo BAN THANG (thay xG khi chua co nguon xG). Quyet dinh 15.3E + muc 8 (xG thay bang ban thang).
import { DC_RHO, XG_MAX_GAMES, clamp, homeAdvantage, lambdaFrom, outcome1x2, scoreMatrix, spAdjust, xgWeighted } from "../../engine/index.ts";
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
}
export interface Prediction {
  lambdaHome: number; lambdaAway: number;
  /** Cac dieu chinh da ap dung (de ghi payload): he so H2H, SP cong them. */
  adj?: { h2hHome: number; h2hAway: number; spHome: number; spAway: number };
  homePct: number; drawPct: number; awayPct: number;   // phan tram, tong dung 100.0
  nHome: number; nAway: number;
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

export function predictWithModel(model: LeagueModel, homeId: string, awayId: string, minGames = MIN_GAMES, ctx?: MatchContext): Prediction | null {
  const { ls, games, avgs } = model;
  const h = teamStrength(homeId, games, avgs, ls.avgGoals, minGames);
  const a = teamStrength(awayId, games, avgs, ls.avgGoals, minGames);
  return h && a ? combine(h, a, ls, ctx) : null;
}

/** CT1+CT2 -> lambda, ap CT3 (H2H) va CT5 (SP_Edge), roi Poisson Dixon-Coles. */
export function combine(h: { attack: number; defence: number; n: number }, a: { attack: number; defence: number; n: number }, ls: LeagueStats, ctx?: MatchContext): Prediction {
  const ha = Math.sqrt(homeAdvantage(ls.homeAvg, ls.awayAvg));
  const fh = ctx?.h2h?.home ?? 1, fa = ctx?.h2h?.away ?? 1;
  const sp = ctx?.spEdge != null ? spAdjust(ctx.spEdge) : { home: 0, away: 0 };
  const lh = clamp(lambdaFrom(h.attack, a.defence, ls.avgGoals, [ha, fh], sp.home), 0.2, 4);
  const la = clamp(lambdaFrom(a.attack, h.defence, ls.avgGoals, [1 / ha, fa], sp.away), 0.2, 4);
  const o = outcome1x2(scoreMatrix(lh, la, 10, DC_RHO));
  const home = Math.round(o.home * 1000) / 10;
  const away = Math.round(o.away * 1000) / 10;
  const draw = Math.round((100 - home - away) * 10) / 10; // dam bao tong 100.0
  return { adj: { h2hHome: fh, h2hAway: fa, spHome: sp.home, spAway: sp.away }, lambdaHome: Math.round(lh * 100) / 100, lambdaAway: Math.round(la * 100) / 100, homePct: home, drawPct: draw, awayPct: away, nHome: h.n, nAway: a.n };
}
