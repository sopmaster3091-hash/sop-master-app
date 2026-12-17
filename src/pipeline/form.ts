// CT1: suc manh tu 10 tran gan nhat o MOI dau truong (giai, cup, cup phu), trong so 0.10 / 0.06, hieu chinh doi thu bang Elo.
// Dung ban thang thay xG (chua co nguon xG). Moc Elo = trung binh Elo hai doi cua tran sap da, nen chenh lech giua hai doi duoc phan anh.
import { XG_MAX_GAMES, opponentFactorByElo, xgWeighted } from "../../engine/index.ts";
import type { EloTable } from "./elo.ts";
import { MIN_GAMES, combine, type MatchContext, type LeagueStats, type Prediction } from "./strength.ts";

/** Mot tran da da cua doi, nhin tu phia doi do. */
export interface FormMatch { date: string; opponent: string; gf: number; ga: number; atHome: boolean; competition: string | null }
export interface TeamForm { home: FormMatch[]; away: FormMatch[] }

export function formStrength(games: FormMatch[], refElo: number, elo: EloTable): { attack: number; defence: number; n: number; estimated: string[] } | null {
  const att: number[] = [], def: number[] = [], estimated: string[] = [];
  for (const g of [...games].sort((a, b) => b.date.localeCompare(a.date)).slice(0, XG_MAX_GAMES)) {
    let opp = elo.get(g.opponent);
    if (opp === null) { opp = elo.estimate(g.competition); estimated.push(`${g.opponent}=${opp}`); }   // ghi lai de bo sung ten
    att.push(g.gf * opponentFactorByElo(opp, refElo));
    def.push(g.ga * opponentFactorByElo(refElo, opp));
  }
  return att.length < MIN_GAMES ? null : { attack: xgWeighted(att), defence: xgWeighted(def), n: att.length, estimated };
}

/** Trung binh ban thang chu / khach tu chinh cac tran phong do (dung cho cup). Moi tran chi tinh mot lan. */
export function formLeagueStats(forms: { team: string; games: FormMatch[] }[]): LeagueStats | null {
  const seen = new Map<string, [number, number]>();
  for (const f of forms) for (const g of f.games) {
    const home = g.atHome ? f.team : g.opponent, away = g.atHome ? g.opponent : f.team;
    seen.set(`${g.date}|${home}|${away}`, g.atHome ? [g.gf, g.ga] : [g.ga, g.gf]);
  }
  if (seen.size < 30) return null;
  const all = [...seen.values()], homeAvg = all.reduce((s, x) => s + x[0], 0) / all.length, awayAvg = all.reduce((s, x) => s + x[1], 0) / all.length;
  return { homeAvg, awayAvg, avgGoals: (homeAvg + awayAvg) / 2, matches: all.length };
}

export function predictFromForm(form: TeamForm, homeElo: number, awayElo: number, elo: EloTable, ls: LeagueStats, ctx?: MatchContext): { pred: Prediction; refElo: number; estimated: string[] } | null {
  const refElo = (homeElo + awayElo) / 2;
  const h = formStrength(form.home, refElo, elo), a = formStrength(form.away, refElo, elo);
  return h && a ? { pred: combine(h, a, ls, ctx), refElo, estimated: [...h.estimated, ...a.estimated] } : null;
}
