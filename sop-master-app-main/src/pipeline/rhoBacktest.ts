// Backtest he so Dixon-Coles rho tren ket qua that (CSV football-data.co.uk). Ham thuan, khong goi mang.
// Cach lam: voi tung tran, chi dung cac tran DA DA TRUOC ngay do cua CUNG giai va CUNG mua (giong cach GD1 dung fixtures_cache),
// tinh lambda bang dung mo hinh GD1 (predictWithModel), roi voi moi rho trong luoi tinh xac suat 1X2 va cham diem log-loss.
// lambda khong phu thuoc rho nen chi tinh mot lan cho moi tran.
import { outcome1x2, scoreMatrix } from "../../engine/index.ts";
import { buildLeagueModel, MIN_GAMES, predictWithModel } from "./strength.ts";
import { parseCsv, parseFdDate } from "../providers/footballDataCsv.ts";
import type { FixtureRow } from "../repo.ts";

export interface ResultRow { league: string; season: string; date: string; home: string; away: string; hg: number; ag: number }

/** CSV football-data (cot Date, HomeTeam, AwayTeam, FTHG, FTAG) -> ket qua. Dong thieu ti so bi bo. */
export function parseResultsCsv(text: string, league: string, season: string): ResultRow[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const h = rows[0].map((x) => x.trim()), ix = (n: string) => h.indexOf(n);
  const [iD, iH, iA, iG, iB] = [ix("Date"), ix("HomeTeam"), ix("AwayTeam"), ix("FTHG"), ix("FTAG")];
  if (iD < 0 || iH < 0 || iA < 0 || iG < 0 || iB < 0) return [];
  const out: ResultRow[] = [];
  for (const r of rows.slice(1)) {
    const date = parseFdDate(r[iD] ?? ""), hg = /^\d+$/.test((r[iG] ?? "").trim()) ? Number(r[iG]) : null, ag = /^\d+$/.test((r[iB] ?? "").trim()) ? Number(r[iB]) : null;
    if (!date || hg === null || ag === null || !r[iH]?.trim() || !r[iA]?.trim()) continue;
    out.push({ league, season, date, home: r[iH].trim(), away: r[iA].trim(), hg, ag });
  }
  return out;
}

export interface RhoScore { rho: number; logLoss: number; predictedDrawPct: number }
export interface RhoBacktest { n: number; actualDrawPct: number; scores: RhoScore[]; best: RhoScore | null; atZero: RhoScore | null }

export const RHO_GRID = [-0.2, -0.16, -0.12, -0.1, -0.08, -0.06, -0.04, -0.02, 0, 0.02];

export function backtestRho(results: ResultRow[], grid: number[] = RHO_GRID, minGames = MIN_GAMES): RhoBacktest {
  const groups = new Map<string, ResultRow[]>();
  for (const r of results) { const k = `${r.league}|${r.season}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const samples: { lh: number; la: number; actual: "h" | "d" | "a" }[] = [];
  for (const rows of groups.values()) {
    rows.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 0; i < rows.length; i++) {
      const m = rows[i];
      const prior = rows.filter((x) => x.date < m.date).map((x): FixtureRow => ({
        provider: "csv", provider_fixture_id: "", league_code: x.league, season: x.season, kickoff_utc: x.date + "T12:00:00Z", status: "FT",
        home_name: x.home, away_name: x.away, home_club_id: x.home, away_club_id: x.away, goals_home: x.hg, goals_away: x.ag,
      }));
      const model = buildLeagueModel(prior);
      const p = model ? predictWithModel(model, m.home, m.away, minGames) : null;
      if (!p) continue;
      samples.push({ lh: p.lambdaHome, la: p.lambdaAway, actual: m.hg > m.ag ? "h" : m.hg < m.ag ? "a" : "d" });
    }
  }
  const n = samples.length;
  if (n === 0) return { n: 0, actualDrawPct: 0, scores: [], best: null, atZero: null };
  const eps = 1e-12;
  const scores: RhoScore[] = grid.map((rho) => {
    let ll = 0, draw = 0;
    for (const s of samples) {
      const o = outcome1x2(scoreMatrix(s.lh, s.la, 10, rho));
      ll -= Math.log(Math.max(eps, s.actual === "h" ? o.home : s.actual === "a" ? o.away : o.draw));
      draw += o.draw;
    }
    return { rho, logLoss: ll / n, predictedDrawPct: Math.round((draw / n) * 1000) / 10 };
  });
  const best = scores.reduce((a, b) => (b.logLoss < a.logLoss ? b : a));
  return { n, actualDrawPct: Math.round((samples.filter((s) => s.actual === "d").length / n) * 1000) / 10, scores, best, atZero: scores.find((s) => s.rho === 0) ?? null };
}
