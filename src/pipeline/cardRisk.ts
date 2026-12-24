// CT10: dau vao CCRI tu CSV football-data.co.uk (the cua trong tai, pham loi cua tung doi), TINH THEO TIME-DECAY nhu CT1 (engine/xg.ts xgWeighted): 10 tran gan nhat,
// 5 tran moi nhat moi tran w = 0.10, 5 tran cu hon moi tran w = 0.06, thieu tran thi chuan hoa lai. Khong con la trung binh cong.
// Ten trong tai cua TRAN SAP DA phai lay tu nguon khac (refereeOf); chua co thi tra null, khong dien thay.
import { FD_CSV_CODE, fdCsvUrl, parseFdCsv, sameReferee } from "../providers/footballDataCsv.ts";
import type { FdMatch } from "../providers/footballDataCsv.ts";
import type { LeagueCode } from "../providers/types.ts";
import type { CardInputs } from "./baseline.ts";
import { xgWeighted, XG_MAX_GAMES } from "../../engine/xg.ts";

export interface RefereeAvg { yellow: number; red: number; games: number }
export interface CardStats {
  /** Tong the vang / the do moi tran cua trong tai (ca hai doi), time-decay 10 tran gan nhat cua trong tai. null neu chua du tran. */
  referee(name: string): RefereeAvg | null;
  /** Pham loi cua CLB, time-decay 10 tran gan nhat (san nha lay HF, san khach lay AF). `avg` la gia tri da decay. null neu chua du tran. */
  fouls(clubId: string): { avg: number; games: number } | null;
  /** So tran da biet cua trong tai / CLB (de ghi ly do khi thieu mau). Tuy chon. */
  refereeGames?(name: string): number;
  foulGames?(clubId: string): number;
}
export interface CardStatsOpts { minRefGames?: number; teamGames?: number; minTeamGames?: number }

/** rows: cac tran da da (moi ngay, co the gop 2 mua). resolve: ten doi trong CSV -> ma CLB. Chi dung tran truoc asOf. */
export function buildCardStats(rows: FdMatch[], resolve: (teamName: string) => string | null, asOf: Date, o: CardStatsOpts = {}): CardStats {
  const { minRefGames = 3, teamGames = XG_MAX_GAMES, minTeamGames = 5 } = o;   // trong tai: toi thieu 3 tran; doi: 5 tran tro len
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
      const m = refRows.filter((r) => sameReferee(r.referee!, name)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, XG_MAX_GAMES);   // moi nhat truoc
      if (m.length < minRefGames) return null;
      return { yellow: xgWeighted(m.map((r) => r.hy! + r.ay!)), red: xgWeighted(m.map((r) => r.hr! + r.ar!)), games: m.length };
    },
    refereeGames(name) { return refRows.filter((r) => sameReferee(r.referee!, name)).length; },
    foulGames(clubId) { return (byClub.get(clubId) ?? []).length; },
    fouls(clubId) {
      const a = (byClub.get(clubId) ?? []).sort((x, y) => y.date.localeCompare(x.date)).slice(0, teamGames);
      return a.length < minTeamGames ? null : { avg: xgWeighted(a.map((x) => x.f)), games: a.length };
    },
  };
}

export type CardRiskFn = (homeId: string, awayId: string, league: LeagueCode, kickoffUtc: string) => Promise<CardInputs | null>;
export type RefereeOf = (homeId: string, awayId: string, league: LeagueCode, kickoffUtc: string) => Promise<string | null>;

/** Nhu cardInputsFrom nhung kem LY DO khi khong tinh duoc (ghi vao log de biet vi sao CCRI trong). */
export function cardInputsWhy(stats: CardStats, refereeName: string | null, homeId: string, awayId: string, minTeamGames = 5): { inputs: CardInputs | null; why: string } {
  if (!refereeName) return { inputs: null, why: "chua co ten trong tai (FotMob chua cong bo, hoac khong ghep duoc tran tren trang giai)" };
  // Trang web co the dinh them ten nuoc sau ten ("T. Gerach Germany"): thu ten day du truoc, khong khop thi bot tu cuoi (toi thieu 2 tu).
  const toks = refereeName.trim().split(/\s+/);
  let r: RefereeAvg | null = null, seen = 0;
  for (let n = toks.length; n >= Math.min(2, toks.length) && !r; n--) {
    const nm = toks.slice(0, n).join(" ");
    r = stats.referee(nm);
    seen = Math.max(seen, stats.refereeGames?.(nm) ?? 0);
  }
  const h = stats.fouls(homeId), a = stats.fouls(awayId);
  if (r && h && a) return { inputs: { yellowRefAvg: r.yellow, redRefAvg: r.red, foulsHome: h.avg, foulsAway: a.avg }, why: "" };
  const parts: string[] = [];
  if (!r) parts.push(seen ? `trong tai ${refereeName}: moi co ${seen} tran trong lich su (can toi thieu 3)` : `trong tai ${refereeName}: khong co tran nao trong lich su (chua thay tran nao hoac ten khong khop)`);
  if (!h) parts.push(`doi nha ${homeId}: ${stats.foulGames?.(homeId) ?? "?"} tran co so pham loi (can ${minTeamGames})`);
  if (!a) parts.push(`doi khach ${awayId}: ${stats.foulGames?.(awayId) ?? "?"} tran co so pham loi (can ${minTeamGames})`);
  return { inputs: null, why: parts.join("; ") };
}

/** Ghep CardStats + ten trong tai thanh dau vao CCRI; thieu mot trong ba (trong tai, pham loi nha, pham loi khach) thi null. */
export function cardInputsFrom(stats: CardStats, refereeName: string | null, homeId: string, awayId: string): CardInputs | null {
  return cardInputsWhy(stats, refereeName, homeId, awayId).inputs;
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
    const res = cardInputsWhy(st, await refereeOf!(homeId, awayId, league, ko), homeId, awayId);
    if (!res.inputs) log(`CCRI trong ${league} ${homeId} vs ${awayId}: ${res.why}`);
    return res.inputs;
  };
}
