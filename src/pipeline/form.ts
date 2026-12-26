// CT1: suc manh tu 10 tran gan nhat o MOI dau truong (giai, cup, cup phu), trong so 0.10 / 0.06, hieu chinh doi thu bang Elo.
// Dung ban thang thay xG (chua co nguon xG). Moc Elo = trung binh Elo hai doi cua tran sap da, nen chenh lech giua hai doi duoc phan anh.
import { XG_MAX_GAMES, opponentFactorByElo, xgWeighted } from "../../engine/index.ts";
import type { EloTable } from "./elo.ts";
import { MIN_GAMES, combine, type MatchContext, type LeagueStats, type Prediction } from "./strength.ts";

/** Mot tran da da cua doi, nhin tu phia doi do. */
export interface FormMatch { date: string; opponent: string; gf: number; ga: number; atHome: boolean; competition: string | null }
export interface TeamForm { home: FormMatch[]; away: FormMatch[] }

/** Ty trong phong do so voi tham chieu Elo. Chon tu doi chieu 15 tran C3 ngay 17/12/2026 voi keo mo cua 1X2 (0.5-0.6 tot nhat); CHUA kiem tren ket qua that. */
export const FORM_WEIGHT = 0.6;

export interface FormPrior { avgGoals: number; teamElo: number; oppElo: number }

/** Suc manh tu phong do. Du MIN_GAMES (6) tran: nhu cu. It hon (ke ca 0): VAN TINH, co ve gia tri tham chieu theo ti le n/6
 *  (tham chieu = trung binh ban thang x he so chenh Elo hai doi) de mau nho khong ra so cuc doan. Khong co prior va 0 tran -> null. */
export function formStrength(games: FormMatch[], refElo: number, elo: EloTable, prior?: FormPrior): { attack: number; defence: number; n: number; estimated: string[]; partial: boolean } | null {
  const att: number[] = [], def: number[] = [], estimated: string[] = [];
  for (const g of [...games].sort((a, b) => b.date.localeCompare(a.date)).slice(0, XG_MAX_GAMES)) {
    let opp = elo.get(g.opponent), sameTier = false;
    if (opp === null) { const e = elo.estimateFor(g.competition); opp = e.elo; sameTier = e.tier === 0; estimated.push(`${g.opponent}=${opp}`); }   // ghi lai de bo sung ten
    // Doi thieu Elo: hang duoi (cup trong nuoc...) thi hieu chinh theo Elo TB cua hang do; cung hang thi he so = 1.
    att.push(g.gf * (sameTier ? 1 : opponentFactorByElo(opp, refElo)));
    def.push(g.ga * (sameTier ? 1 : opponentFactorByElo(refElo, opp)));
  }
  const n = att.length;
  if (!prior) return n >= MIN_GAMES ? { attack: xgWeighted(att), defence: xgWeighted(def), n, estimated, partial: false } : null;
  const pAtt = prior.avgGoals * opponentFactorByElo(prior.teamElo, prior.oppElo), pDef = prior.avgGoals * opponentFactorByElo(prior.oppElo, prior.teamElo);
  if (n === 0) return { attack: pAtt, defence: pDef, n, estimated, partial: true };
  // Duoi 6 tran: bu phan thieu bang tham chieu Elo. Sau do MOI doi deu tron voi tham chieu (trung binh nhan) de chenh lech Elo hai doi vao thang xG.
  const w = Math.min(1, n / MIN_GAMES);
  const mix = (xs: number[], p: number): number => (w * xgWeighted(xs) + (1 - w) * p) ** FORM_WEIGHT * p ** (1 - FORM_WEIGHT);
  return { attack: mix(att, pAtt), defence: mix(def, pDef), n, estimated, partial: n < MIN_GAMES };
}

/** Trung binh ban thang chu / khach tu chinh cac tran phong do (dung cho cup). Moi tran chi tinh mot lan. */
export function formLeagueStats(forms: { team: string; games: FormMatch[] }[]): LeagueStats | null {
  const seen = new Map<string, [number, number]>();
  for (const f of forms) for (const g of f.games) {
    const home = g.atHome ? f.team : g.opponent, away = g.atHome ? g.opponent : f.team;
    seen.set(`${g.date}|${home}|${away}`, g.atHome ? [g.gf, g.ga] : [g.ga, g.gf]);
  }
  if (seen.size === 0) return null;
  // Trung binh that tu cac tran co duoc (khong tron gia tri mac dinh). Khong co tran nao -> null, tran do de trong.
  const all = [...seen.values()], homeAvg = all.reduce((s, x) => s + x[0], 0) / all.length, awayAvg = all.reduce((s, x) => s + x[1], 0) / all.length;
  return { homeAvg, awayAvg, avgGoals: (homeAvg + awayAvg) / 2, matches: all.length };
}

export function predictFromForm(form: TeamForm, homeElo: number, awayElo: number, elo: EloTable, ls: LeagueStats, ctx?: MatchContext): { pred: Prediction; refElo: number; estimated: string[]; partial: boolean } | null {
  const refElo = (homeElo + awayElo) / 2;
  const h = formStrength(form.home, refElo, elo, { avgGoals: ls.avgGoals, teamElo: homeElo, oppElo: awayElo });
  const a = formStrength(form.away, refElo, elo, { avgGoals: ls.avgGoals, teamElo: awayElo, oppElo: homeElo });
  return h && a ? { pred: combine(h, a, ls, ctx), refElo, estimated: [...h.estimated, ...a.estimated], partial: h.partial || a.partial } : null;
}

/** Cot phong do 5 tran cho giao dien (match_side_markets). Moi nhat truoc, W/D/L theo ti so; gf/ga = trung binh ban thang/thua 5 tran do (lam tron 2 so).
 *  Khong co tran nao -> null: KHONG ghi gi (D1), de giao dien tiep tuc hien "Chua co du lieu" thay vi ghi de so lieu cu bang rong. */
export function sideFormOf(games: FormMatch[], max = 5): { results: ("W" | "D" | "L")[]; gf: number; ga: number } | null {
  const last = [...games].sort((a, b) => b.date.localeCompare(a.date)).slice(0, max);
  if (last.length === 0) return null;
  const avg = (xs: number[]): number => Math.round((xs.reduce((t, x) => t + x, 0) / xs.length) * 100) / 100;
  return { results: last.map((g) => (g.gf > g.ga ? "W" : g.gf < g.ga ? "L" : "D")), gf: avg(last.map((g) => g.gf)), ga: avg(last.map((g) => g.ga)) };
}
