// Loi choi tung CLB theo thang. Thuan tinh toan, khong I/O.
import { xgWeighted, XG_MAX_GAMES } from "../engine/xg.ts";

export interface StyleRow { team: string; match_date: string; corners_for: number; corners_against: number; goals_for: number | null; goals_against: number | null }
export interface StyleFlag { metric: "corners_for" | "corners_against" | "goal_diff"; delta: number; sd: number }
export interface StyleSnapshot { club_id: string; snapshot_month: string; games: number; corners_for: number; corners_against: number; goal_diff: number | null; flags: StyleFlag[] }

const round = (x: number): number => Math.round(x * 100) / 100;
const METRICS = ["corners_for", "corners_against", "goal_diff"] as const;

/** Chi so cua mot CLB tren cac tran TRUOC ngay cutoff (moi nhat truoc). Duoi 5 tran thi null. */
function measure(rows: StyleRow[], cutoff: string) {
  const a = rows.filter((r) => r.match_date < cutoff).sort((x, y) => y.match_date.localeCompare(x.match_date)).slice(0, XG_MAX_GAMES);
  if (a.length < 5) return null;
  const hasGoals = a.every((r) => r.goals_for !== null && r.goals_against !== null);
  return {
    games: a.length,
    corners_for: xgWeighted(a.map((r) => Number(r.corners_for))),
    corners_against: xgWeighted(a.map((r) => Number(r.corners_against))),
    goal_diff: hasGoals ? xgWeighted(a.map((r) => Number(r.goals_for) - Number(r.goals_against))) : null,
  };
}

export function styleSnapshots(history: StyleRow[], leagueOf: Map<string, string>, now: Date): StyleSnapshot[] {
  const month = (back: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 10);
  const cur = month(0), prev = month(1);
  const by = new Map<string, StyleRow[]>();
  for (const r of history) { const a = by.get(r.team) ?? []; a.push(r); by.set(r.team, a); }
  const items = [...by].flatMap(([club, rows]) => {
    const c = measure(rows, cur);
    // CLB khong da tran nao trong 60 ngay (xuong hang, nghi dai) thi bo qua.
    const stale = !rows.some((r) => r.match_date >= month(2) && r.match_date < cur);
    return c && !stale ? [{ club, league: leagueOf.get(club) ?? "?", c, p: measure(rows, prev) }] : [];
  });
  const sd = new Map<string, number>();
  for (const league of new Set(items.map((i) => i.league))) for (const m of METRICS) {
    const d = items.filter((i) => i.league === league).flatMap((i) => { const a = i.c[m], b = i.p?.[m] ?? null; return a === null || b === null ? [] : [a - b]; });
    if (d.length < 8) continue;
    const mean = d.reduce((s, x) => s + x, 0) / d.length;
    sd.set(`${league}|${m}`, Math.sqrt(d.reduce((s, x) => s + (x - mean) ** 2, 0) / (d.length - 1)));
  }
  return items.map(({ club, league, c, p }) => ({
    club_id: club, snapshot_month: cur, games: c.games, corners_for: round(c.corners_for), corners_against: round(c.corners_against),
    goal_diff: c.goal_diff === null ? null : round(c.goal_diff),
    flags: METRICS.flatMap((m) => {
      const a = c[m], b = p?.[m] ?? null, s = sd.get(`${league}|${m}`);
      return a !== null && b !== null && s && Math.abs(a - b) >= 2 * s ? [{ metric: m, delta: round(a - b), sd: round(s) }] : [];
    }),
  }));
}
