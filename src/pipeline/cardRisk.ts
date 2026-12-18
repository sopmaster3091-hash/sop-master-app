// CT10: dau vao CCRI tu CSV football-data.co.uk (trung binh the cua trong tai, trung binh pham loi cua tung doi).
// Ten trong tai cua TRAN SAP DA phai lay tu nguon khac (refereeOf); chua co thi tra null, khong dien thay.
import { FD_CSV_CODE, fdCsvUrl, parseFdCsv, sameReferee } from "../providers/footballDataCsv.ts";
import type { FdMatch } from "../providers/footballDataCsv.ts";
import type { LeagueCode } from "../providers/types.ts";
import type { CardInputs } from "./baseline.ts";

export interface RefereeAvg { yellow: number; red: number; games: number }
export interface CardStats {
  /** TB tong the vang / the do moi tran cua trong tai (ca hai doi). null neu chua du tran. */
  referee(name: string): RefereeAvg | null;
  /** TB pham loi cua CLB trong cac tran gan nhat (san nha lay HF, san khach lay AF). null neu chua du tran. */
  fouls(clubId: string): { avg: number; games: number } | null;
}
export interface CardStatsOpts { minRefGames?: number; teamGames?: number; minTeamGames?: number }

/** rows: cac tran da da (moi ngay, co the gop 2 mua). resolve: ten doi trong CSV -> ma CLB. Chi dung tran truoc asOf. */
export function buildCardStats(rows: FdMatch[], resolve: (teamName: string) => string | null, asOf: Date, o: CardStatsOpts = {}): CardStats {
  const { minRefGames = 5, teamGames = 10, minTeamGames = 5 } = o;
  const cutoff = asOf.toISOString().slice(0, 10);
  const past = rows.filter((r) => r.date < cutoff);
  const refRows = past.filter((r) => r.referee && [r.hy, r.ay, r.hr, r.ar].every((x) => x !== null));
  const byClub = new Map<string, { date: string; f: number }[]>();
  for (const r of past) {
    const pairs: [string, number | null][] = [[r.home, r.hf], [r.away, r.af]];
    for (const [name, f] of pairs) { const id = resolve(name); if (id && f !== null) { const a = byClub.get(id) ?? []; a.push({ date: r.date, f }); byClub.set(id, a); } }
  }
  return {
    referee(name) {
      const m = refRows.filter((r) => sameReferee(r.referee!, name));
      if (m.length < minRefGames) return null;
      return { yellow: m.reduce((s, r) => s + r.hy! + r.ay!, 0) / m.length, red: m.reduce((s, r) => s + r.hr! + r.ar!, 0) / m.length, games: m.length };
    },
    fouls(clubId) {
      const a = (byClub.get(clubId) ?? []).sort((x, y) => y.date.localeCompare(x.date)).slice(0, teamGames);
      return a.length < minTeamGames ? null : { avg: a.reduce((s, x) => s + x.f, 0) / a.length, games: a.length };
    },
  };
}

export type CardRiskFn = (homeId: string, awayId: string, league: LeagueCode, kickoffUtc: string) => Promise<CardInputs | null>;
export type RefereeOf = (homeId: string, awayId: string, league: LeagueCode, kickoffUtc: string) => Promise<string | null>;

/** Ghep CardStats + ten trong tai thanh dau vao CCRI; thieu mot trong ba (trong tai, pham loi nha, pham loi khach) thi null. */
export function cardInputsFrom(stats: CardStats, refereeName: string | null, homeId: string, awayId: string): CardInputs | null {
  if (!refereeName) return null;
  // Trang web co the dinh them ten nuoc sau ten ("T. Gerach Germany"): thu ten day du truoc, khong khop thi bot tu cuoi (toi thieu 2 tu).
  const toks = refereeName.trim().split(/\s+/);
  let r: RefereeAvg | null = null;
  for (let n = toks.length; n >= Math.min(2, toks.length) && !r; n--) r = stats.referee(toks.slice(0, n).join(" "));
  const h = stats.fouls(homeId), a = stats.fouls(awayId);
  return r && h && a ? { yellowRefAvg: r.yellow, redRefAvg: r.red, foulsHome: h.avg, foulsAway: a.avg } : null;
}

/** Tai CSV mua hien tai + mua truoc (de dau mua van du mau) cho cac giai VDQG; giai nao loi thi bo qua giai do. Tra ve ham cardRisk cho runBaseline, hoac null neu khong giai nao tai duoc. */
export async function loadCardRisk(opts: { leagues: LeagueCode[]; /** The/pham loi/trong tai tung tran tu FotMob (bang match_card_history). Giai nao co dong o day thi dung FotMob, khong tai CSV. */ history?: (FdMatch & { league: string })[]; season: string; now: Date; fetchImpl?: typeof fetch; resolve: (name: string, league: LeagueCode) => string | null; refereeOf?: RefereeOf; log?: (s: string) => void }): Promise<CardRiskFn | null> {
  const { leagues, season, now, resolve, refereeOf } = opts, f = opts.fetchImpl ?? fetch, log = opts.log ?? (() => {});
  if (!refereeOf) { log("CCRI: chua co nguon ten trong tai cho tran sap da, bo qua (khong tai CSV)"); return null; }
  const per = new Map<LeagueCode, CardStats>();
  for (const lg of leagues) {
    const own = (opts.history ?? []).filter((r) => r.league === lg);
    if (own.length) { per.set(lg, buildCardStats(own, (n) => resolve(n, lg), now)); log(`CCRI ${lg}: ${own.length} tran FotMob, ${own.filter((r) => r.referee).length} co trong tai`); continue; }
    if (!FD_CSV_CODE[lg]) continue;
    const rows: FdMatch[] = [];
    for (const s of [String(Number(season) - 1), season]) {
      const url = fdCsvUrl(lg, s)!;
      try { const r = await f(url); if (r.ok) rows.push(...parseFdCsv(await r.text())); else log(`CCRI ${lg} ${s}: HTTP ${r.status}`); } catch (e) { log(`CCRI ${lg} ${s}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (rows.length) { per.set(lg, buildCardStats(rows, (n) => resolve(n, lg), now)); log(`CCRI ${lg}: ${rows.length} tran, ${rows.filter((r) => r.referee).length} co trong tai`); }
  }
  if (!per.size) return null;
  return async (homeId, awayId, league, ko) => {
    const st = per.get(league);
    if (!st) return null;
    return cardInputsFrom(st, await refereeOf!(homeId, awayId, league, ko), homeId, awayId);
  };
}
