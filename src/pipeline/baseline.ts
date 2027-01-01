// GD1: dong bo lich/ket qua, tinh xac suat Poisson theo ban thang, ghi baseline_scans. Moi so deu co nguon (D1).
import type { EloTable } from "./elo.ts";
import { formLeagueStats, predictFromForm, sideFormOf, type TeamForm } from "./form.ts";
import { checkPriorAudit } from "./priorAudit.ts";
import { fillH2H, locateExtra } from "./h2h.ts";
import type { H2HReport, H2HSource, H2HSupplement } from "./h2h.ts";
import { ClubMatcher } from "../clubMatch.ts";
import type { ClubRef } from "../clubMatch.ts";
import { CCRI_THRESHOLD, DC_RHO, ccri, ccriFlag, matchIdFromClubIds, spEdge } from "../../engine/index.ts";
import type { SetPieceTeam } from "../../engine/index.ts";
import { h2hContextFor, careerOf } from "./h2hContext.ts";
import type { FixtureProvider, LeagueCode, NormFixture, OddsProvider } from "../providers/types.ts";
import type { OddsFeed } from "../providers/freeSources.ts";
import type { EspnEvent } from "../providers/espnOdds.ts";
import { normalizeName } from "../clubMatch.ts";
import { ProviderError } from "../providers/types.ts";
import type { BaselineRow } from "../repo.ts";
import { ApiBudget } from "./apiBudget.ts";
import { FixtureLocator, OutOfBudget } from "./fixtureLocator.ts";
import { currentColumns, openingColumns, pickOpeningOdds } from "./openingOdds.ts";
import { fetchFixtures, flushUsage } from "./providers.ts";
import { toFixtureRow } from "../repo.ts";
import type { FixtureRow, Repo } from "../repo.ts";
import { buildLeagueModel, lastXg, MIN_GAMES, predictWithModel, xgSetPiece, type Prediction } from "./strength.ts";
import type { LeagueModel } from "./strength.ts";
import type { MatchContext, XgGame } from "./strength.ts";
import { scanWindowUtc, utcDateDashed } from "../time.ts";

export const LEAGUE_NAME: Record<LeagueCode, string> = {
  EPL: "Premier League", LALIGA: "La Liga", SERIE_A: "Serie A", BUNDESLIGA: "Bundesliga", LIGUE_1: "Ligue 1",
  C1: "Champions League", C2: "Europa League", C3: "Conference League",
};
export const DOMESTIC: LeagueCode[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"];
export const MISSING = "[THIEU DU LIEU - CAN BO SUNG THU CONG]";
export const OK_STATUS = "[DU LIEU CHUAN]";

/** Dau vao CCRI (Cong thuc 10): TB the vang/do cua trong tai va TB pham loi moi doi. null neu chua co. */
export interface CardInputs { yellowRefAvg: number; redRefAvg: number; foulsHome: number; foulsAway: number }
export const CCRI_FLAG = "[CANH BAO KEO THE VALUE]";

/** Du xG that cho CA HAI doi? minGames khong truyen thi dung MIN_GAMES (khong de undefined lam phep so sanh luon sai). */
export const enoughXg = (xg: { home: unknown[]; away: unknown[] }, minGames?: number): boolean => xg.home.length >= (minGames ?? MIN_GAMES) && xg.away.length >= (minGames ?? MIN_GAMES);

export interface BaselineDeps {
  repo: Repo; providers: FixtureProvider[]; now: Date; leagues: LeagueCode[]; season: string;
  windowHours?: number; minGames?: number;
  /** CT5: SP_xG tan cong / SP_xGA phong ngu bong chet (time-decay) cua hai doi. Chua co nguon mien phi -> khong truyen thi bo qua (khong dien thay). */
  setPieces?: (homeId: string, awayId: string, league: LeagueCode, kickoffUtc: string) => Promise<{ home: SetPieceTeam; away: SetPieceTeam } | null>;
  /** CT10: trong tai + pham loi. Chua co nguon -> khong truyen thi composite_card_risk_index de trong. */
  cardRisk?: (homeId: string, awayId: string, league: LeagueCode, kickoffUtc: string) => Promise<CardInputs | null>;
  /** Giong cardRisk nhung can bang alias CLB de ghep ten doi trong CSV: nhan ham doi ten -> ma CLB, tra ve ham cardRisk (hoac null). Dung khi khong truyen cardRisk. */
  cardRiskFactory?: (resolve: (name: string, league: LeagueCode) => string | null) => Promise<NonNullable<BaselineDeps["cardRisk"]> | null>;
  /** Neu co: lay ke mo cua (1X2, chap, tai/xiu) tu API-Football de hien tren the tran GD1. Khong co thi bo qua buoc nay. */
  odds?: OddsProvider & FixtureProvider; dailyLimit?: number;
  /** Neu co: dien lich su doi dau (h2h_history) cho the tran. */
  h2h?: H2HSource;
  /** Nhanh H2H bo sung (LiveScore). */
  h2hExtra?: H2HSupplement;
  /** Bang Elo: co thi CT1 tinh tu 10 tran gan nhat o moi dau truong (ca 8 giai). */
  elo?: EloTable;
  /** Nguon lich/kèo phu theo ngay UTC khong chia giai (BongdaInfo): chi dung lap cho trong khi cac nguon khac thieu tran, giai duoc suy tu CLB. */
  extraSchedule?: OddsFeed;
  /** Ma giai (leagueID) BongdaInfo -> C1/C2/C3. Chi hang co ma nam trong bang nay moi duoc lap cho trong cho cac cup; khong khai bao thi BongdaInfo KHONG lap C1/C2/C3. */
  bongdaCupIds?: Record<string, LeagueCode>;
  /** Keo the (Tai/Xiu tong the ca tran) tu API: ghi card_ou_line/card_odds_* vao match_side_markets. Khong truyen thi bo qua. Loi/bi chan KHONG lam hong GD1. */
  cardPrepare?: (leagues: LeagueCode[]) => void;
  cardOdds?: (m: { league: LeagueCode; home: string[]; away: string[] }) => Promise<{ lines: { line: number; a: number; b: number }[]; main: { line: number; a: number; b: number } | null; hcp?: { line: number; a: number; b: number } | null; bookmaker: string | null; url: string | null; why: string[] }>;
}

export const DOMESTIC_LEAGUES: readonly string[] = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"];
const CUP_LEAGUES: readonly string[] = ["C1", "C2", "C3"];
// Ten giai da bo dau (plain): cup quoc noi moi nuoc mot chu (Coppa Italia, Copa del Rey, Coupe de France, DFB Pokal, Taca), sieu cup, giao huu.
const CUP_LABEL = /cup|coppa|copa|coupe|pokal|\btaca\b|trophy|trofeo|shield|friendl|giao huu|\b(champions|europa|conference|uefa|ucl|uel|uecl|c1|c2|c3)\b/;

/** "123:C1,456:C2" -> { "123": "C1", "456": "C2" }. Muc sai dinh dang hoac khong phai C1/C2/C3 bi bo. */
export function parseCupIds(raw: string | undefined): Record<string, LeagueCode> {
  const out: Record<string, LeagueCode> = {};
  for (const part of (raw ?? "").split(",")) {
    const [id, lg] = part.split(":").map((x) => x.trim());
    if (id && /^\d+$/.test(id) && CUP_LEAGUES.includes(lg)) out[id] = lg as LeagueCode;
  }
  return out;
}

const plain = (t: string): string => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
/** Ten giai BongdaInfo -> cup. CHI nhan ten khop han (danh sach trang); AFC/CAF Champions League, nu, tre, vong loai... khong khop nen khong bi nhan nham. */
const CUP_LABELS: [LeagueCode, RegExp][] = [
  ["C1", /^(c1|ucl|uefa cl|(uefa )?champions? league|cup c1( chau au)?|uefa champions? league)$/],
  ["C2", /^(c2|uel|uefa el|(uefa )?europa league|cup c2( chau au)?|uefa europa league)$/],
  ["C3", /^(c3|uecl|uefa ecl|uefa cfl|(uefa )?(europa )?conference league|cup c3( chau au)?|uefa europa conference league)$/],
];
export function cupOfLabel(label: string | undefined): LeagueCode | null {
  const k = plain(label ?? "");
  return CUP_LABELS.find(([, re]) => re.test(k))?.[0] ?? null;
}

const DOMESTIC_CODE: Record<string, string> = { EPL: "eng pr", LALIGA: "spa d1", SERIE_A: "ita d1", BUNDESLIGA: "ger d1", LIGUE_1: "fra d1" };

/** Giai cua mot hang BongdaInfo cho GIAI `league` dang quet, hoac false neu khong duoc lap.
 *  - C1/C2/C3: hang phai la cup do (ma giai khai bao HOAC ten giai khop danh sach) VA ca hai doi co the cup do.
 *  - 5 giai noi dia: ca hai doi cung thuoc DUNG giai do (khong dua vao the C1/C2/C3) va hang khong phai cup. */
export function bongdaRowBelongsTo(league: string, ev: { leagueId?: string; leagueLabel?: string }, homeTags: string[], awayTags: string[], cupIds: Record<string, LeagueCode>): boolean {
  const cup = (ev.leagueId ? cupIds[ev.leagueId] : undefined) ?? cupOfLabel(ev.leagueLabel);
  if (CUP_LEAGUES.includes(league)) return cup === league && homeTags.includes(league) && awayTags.includes(league);
  if (!DOMESTIC_LEAGUES.includes(league)) return false;
  if (cup || CUP_LABEL.test(plain(ev.leagueLabel ?? ""))) return false;
  // Nhan dang ma "ENG PR", "ENG FAC", "SPA D1"...: chi nhan dung ma giai VDQG cua giai dang quet (chan cup quoc noi, sieu cup, hang duoi).
  const code = plain(ev.leagueLabel ?? "");
  if (/^(eng|spa|ita|ger|fra) [a-z0-9]{1,5}$/.test(code) && code !== DOMESTIC_CODE[league]) return false;
  const shared = homeTags.filter((t) => awayTags.includes(t) && DOMESTIC_LEAGUES.includes(t));
  return shared.length === 1 && shared[0] === league;
}
export interface BaselineReport {
  fixturesSynced: number; baselines: number; withProbabilities: number;
  skipped: { fixture: string; reason: string }[]; providerFailures: string[];
  openingOdds?: { filled: number; missing: number; stoppedEarly: string | null; missingMatches?: string[]; reasons?: string[] };
  h2h?: H2HReport;
  /** Phong do 5 tran ghi cho giao dien: so tran co du lieu / thieu, loi ghi (neu co). */
  sideForm?: { written: number; missing: number; error?: string };
  /** Keo the ghi cho giao dien: so tran co / thieu keo, ly do thieu (toi da 10), loi ghi. */
  cardOdds?: { written: number; missing: number; reasons: { match: string; why: string }[]; error?: string };
  /** So tran da ap dung / thieu du lieu cho tung cong thuc ngu canh cua GD1. */
  formulas?: { h2h3d: { applied: number; none: number }; spEdge: { applied: number; none: number }; ccri: { applied: number; flagged: number; none: number } };
}

/** Bo tran trung giua cac nguon: cung cap CLB (hoac cung cap ten khi chua ghep duoc) va gio da lech <= 3 gio. Giu ban dau tien (uu tien nguon xep truoc). */
export function dedupeFixtureRows(rows: FixtureRow[]): FixtureRow[] {
  const key = (r: FixtureRow): string => r.home_club_id && r.away_club_id ? `${r.home_club_id}|${r.away_club_id}` : `n:${normalizeName(r.home_name).join(" ")}|${normalizeName(r.away_name).join(" ")}`;
  const seen = new Map<string, number[]>();
  const out: FixtureRow[] = [];
  for (const r of rows) {
    const k = key(r), t = new Date(r.kickoff_utc).getTime();
    if ((seen.get(k) ?? []).some((x) => Math.abs(x - t) <= 3 * 3600_000)) continue;
    seen.set(k, [...(seen.get(k) ?? []), t]);
    out.push(r);
  }
  return out;
}

export async function runBaseline(d: BaselineDeps): Promise<BaselineReport> {
  const clubs = await d.repo.loadClubs();
  const matcher = new ClubMatcher(clubs, await d.repo.loadAliases());
  const clubById = new Map<string, ClubRef>(clubs.map((c) => [c.club_id, c]));
  const late = await checkPriorAudit(d.repo, d.season, d.now);
  if (late.length) {
    for (const id of late) await d.repo.recordError("E-16", id, "G1", { message: "GD4a chua xong" });
    return { fixturesSynced: 0, baselines: 0, withProbabilities: 0, skipped: [], providerFailures: [`E-16: GD1 bi khoa, ${late.length} tran da ket thuc chua audit: ${late.join(", ")}`] };
  }
  const report: BaselineReport = { fixturesSynced: 0, baselines: 0, withProbabilities: 0, skipped: [], providerFailures: [] };
  const unknown = new Map<string, { alias: string; provider: string; league_code: string }>();
  const upcoming: { row: FixtureRow; league: LeagueCode }[] = [];
  // Chi quet cac tran trong ngay UTC (23:00Z thi la ngay UTC ke tiep); tran da da thi bo. windowHours chi dung cho test.
  const win = d.windowHours !== undefined ? { fromMs: d.now.getTime(), toMs: d.now.getTime() + d.windowHours * 3600_000 } : scanWindowUtc(d.now);
  const from = Math.max(win.fromMs, d.now.getTime()), to = win.toMs;

  const bongdaCache = new Map<string, Promise<EspnEvent[]>>();
  const bongdaDay = (day: string): Promise<EspnEvent[]> => {
    if (!bongdaCache.has(day)) bongdaCache.set(day, d.extraSchedule!.eventsOnUtcDate(d.leagues[0], day).catch((e) => { if (e instanceof ProviderError) { report.providerFailures.push(`${d.extraSchedule!.name} ngay ${day}: ${e.message}`); return []; } throw e; }));
    return bongdaCache.get(day)!;
  };

  for (const league of d.leagues) {
    const res = await fetchFixtures(d.providers, league, d.season);
    report.providerFailures.push(...res.failures);
    // LICH TU NHIEU NGUON SONG SONG: nguon theo mua (football-data, API-Football) + lich theo ngay UTC (LiveScore va ESPN, qua d.odds) + BongdaInfo.
    // Giai nao nguon nay thieu (vd C2, C3 goi free) thi nguon khac bu; tran trung (cung 2 CLB, lech <= 3 gio) chi giu mot.
    const days = [...new Set([from, to - 1].map((ms) => new Date(ms).toISOString().slice(0, 10)))];
    const dayFx: NormFixture[][] = d.odds ? await Promise.all(days.map(async (day) => {
      try { return await d.odds!.fixturesOnDate(league, d.season, day); }
      catch (e) { if (e instanceof ProviderError) { report.providerFailures.push(`${d.odds!.name} ngay ${day} ${league}: ${e.message}`); return []; } throw e; }
    })) : [];
    const extra: NormFixture[] = [];
    if (d.extraSchedule) for (const day of days) {
      const evs = await bongdaDay(day);
      for (const e of evs) {
        const hid = matcher.match(e.homeName), aid = matcher.match(e.awayName);
        if (!hid || !aid) continue;
        if (bongdaRowBelongsTo(league, e, clubById.get(hid)!.competition_tags, clubById.get(aid)!.competition_tags, d.bongdaCupIds ?? {})) extra.push({ provider: "bongdainfo", providerFixtureId: e.id, leagueCode: league, season: d.season, kickoffUtc: e.kickoffUtc, status: "NS", homeName: e.homeName, awayName: e.awayName, goalsHome: null, goalsAway: null });
      }
    }
    const fixtures = [...res.fixtures, ...dayFx.flat(), ...extra];
    const rows = fixtures.map((f) => {
      const hid = matcher.match(f.homeName, league);
      const aid = matcher.match(f.awayName, league);
      if (!hid) unknown.set(`${f.homeName}|${f.provider}`, { alias: f.homeName, provider: f.provider, league_code: league });
      if (!aid) unknown.set(`${f.awayName}|${f.provider}`, { alias: f.awayName, provider: f.provider, league_code: league });
      return toFixtureRow(f, hid, aid);
    });
    const uniq = dedupeFixtureRows(rows);
    await d.repo.upsertFixtures(uniq.filter((r) => r.provider !== "bongdainfo"));   // id BongdaInfo khong on dinh qua cac lan: khong luu vao fixtures_cache
    report.fixturesSynced += uniq.length;
    for (const r of uniq) {
      const t = new Date(r.kickoff_utc).getTime();
      if (r.status === "NS" && t >= from && t <= to) upcoming.push({ row: r, league });
    }
  }
  if (unknown.size) await d.repo.addPendingAliases([...unknown.values()]);

  upcoming.sort((a, b) => a.row.kickoff_utc.localeCompare(b.row.kickoff_utc));
  const baselineRows: Record<string, unknown>[] = [];
  const pend: { base: Record<string, unknown>; row: FixtureRow; league: LeagueCode; label: string; home: ClubRef; away: ClubRef; ko: Date }[] = [];
  const models = new Map<string, LeagueModel | null>();
  for (const { row, league } of upcoming) {
    const label = `${row.home_name} vs ${row.away_name}`;
    if (!row.home_club_id || !row.away_club_id) { report.skipped.push({ fixture: label, reason: "chua ghep duoc ten CLB (xem team_aliases_pending)" }); continue; }
    const ko = new Date(row.kickoff_utc);
    const home = clubById.get(row.home_club_id)!;
    const away = clubById.get(row.away_club_id)!;
    const base: Record<string, unknown> = {
      match_id: matchIdFromClubIds(ko, league, row.home_club_id, row.away_club_id),
      match_order: null,   // danh so theo gio da khi xuat file ngay (moi giai chay luot rieng)
      kickoff_time_gmt7: ko.toISOString(),   // ten cot cu; gia tri la thoi diem tuyet doi (UTC)
      league_name: LEAGUE_NAME[league], league_code: league,
      match_title: `${home.club_name} vs ${away.club_name}`,
      home_team: home.club_name, away_team: away.club_name, match_date: utcDateDashed(ko),
    };
    baselineRows.push(base);
    pend.push({ base, row, league, label, home, away, ko });
  }
  // H2H phai co TRUOC khi tinh xac suat vi Cong thuc 3 dung lich su doi dau de chinh lambda.
  if ((d.h2h || d.h2hExtra) && baselineRows.length) {
    try { report.h2h = await fillH2H(baselineRows, d.h2h, d.season, d.repo, 20, d.h2hExtra, (name, lg) => matcher.match(name, lg) ?? null); }
    catch (e) { report.h2h = { filled: 0, missing: baselineRows.length, fromDb: 0, fromApi: 0, stoppedEarly: String(e) }; }   // H2H la phan bo sung, khong duoc lam hong GD1
  }
  const cardRisk = d.cardRisk ?? (d.cardRiskFactory ? await d.cardRiskFactory((n, lg) => matcher.match(n, lg) ?? null).catch(() => null) : null);
  const fm = { h2h3d: { applied: 0, none: 0 }, spEdge: { applied: 0, none: 0 }, ccri: { applied: 0, flagged: 0, none: 0 } };
  const resolveAny = (name: string): string | null => matcher.match(name) ?? null;
  // CT3 chieu 3: loi o day khong duoc lam hong GD1.
  const career = (await d.repo.loadCoachCareer?.().catch(() => [])) ?? [];
  // loadClubs khong tra head_coach/coach_since: phai lay tu clubMeta, neu khong chieu 2 khong bao gio chay.
  const coachOf = new Map(((await d.repo.clubMeta?.().catch(() => [])) ?? []).map((c) => [c.club_id, c]));
  // CT1: tai phong do cua moi tran truoc, vi trung binh ban thang cua cup tinh tu toan bo cac tran nay.
  const forms = new Map<Record<string, unknown>, TeamForm>();
  const formNote = new Map<Record<string, unknown>, string>();
  // Moi dau truong, ca 8 giai: trang tran LiveScore + (neu thieu) trang ket qua cua tung doi. Nguon loi/thieu KHONG lam mat tran: CT1 van tinh, co ve gia tri tham chieu (form.ts).
  let formStopped = false;
  if (d.elo && d.h2hExtra?.form) {
    for (const { base } of pend) {
      if (formStopped) { formNote.set(base, "nguon LiveScore bi chan/het han muc truoc do"); continue; }
      try {
        const fx = await locateExtra(base, d.h2hExtra, d.season, (name, lg) => matcher.match(name, lg) ?? null);
        const f = fx ? await d.h2hExtra.form(fx) : null;
        if (f) { forms.set(base, f); if (f.home.length < 6 || f.away.length < 6) formNote.set(base, `phong do ${f.home.length}/${f.away.length} tran`); }
        else formNote.set(base, fx ? "trang LiveScore khong co phong do" : "khong tim ra tran o LiveScore");
      } catch (e) {
        formNote.set(base, String(e));
        if (e instanceof ProviderError && (e.kind === "auth" || e.kind === "rate")) formStopped = true;    // bi chan thi dung goi nguon; cac tran con lai van tinh bang Elo
      }
    }
  }
  const pooled = formLeagueStats(pend.flatMap(({ base }) => { const f = forms.get(base); return f ? [{ team: String(base.home_team), games: f.home }, { team: String(base.away_team), games: f.away }] : []; }));
  // xG tu bang team_xg_history; chua co bang / loi doc thi ghi vao bao cao va dung ban thang.
  const since = new Date(d.now.getTime() - 365 * 86400_000).toISOString().slice(0, 10);
  const xgRows = await (d.repo.loadXgHistory?.(since) ?? Promise.resolve([])).catch((e) => { report.providerFailures.push(`team_xg_history: ${String(e)}`); return []; });
  const xgGames = xgRows.flatMap((r) => {
    const teamId = resolveAny(r.team);
    return teamId ? [{ ...r, teamId, oppId: resolveAny(r.opponent) }] : [];
  });
  for (const { base, row, league, label, home, away, ko } of pend) {
    const hid = row.home_club_id!, aid = row.away_club_id!;
    const payload: Record<string, unknown> = {};
    const flags: string[] = [];
    // CT10: CCRI (khong phu thuoc mo hinh Poisson nen tinh ca cho giai cup)
    let ci: CardInputs | null = null;
    if (cardRisk) { try { ci = await cardRisk(hid, aid, league, ko.toISOString()); } catch { ci = null; } }
    if (ci) {
      const v = Math.round(ccri(ci.yellowRefAvg, ci.redRefAvg, ci.foulsHome, ci.foulsAway) * 100) / 100, hot = ccriFlag(v);
      base.composite_card_risk_index = v; fm.ccri.applied++;
      payload.ccri = { value: v, threshold: CCRI_THRESHOLD, flagged: hot, inputs: ci };
      if (hot) { flags.push(CCRI_FLAG); fm.ccri.flagged++; }
    } else fm.ccri.none++;
    let pred: Prediction | null = null;
    let why = formNote.get(base) ?? "chua du so tran de tinh";
    if (DOMESTIC.includes(league) && !models.has(league)) models.set(league, buildLeagueModel(await d.repo.finishedFixtures(league, d.season)));
    const model = DOMESTIC.includes(league) ? models.get(league) ?? null : null;
    const ctx: MatchContext = {};
    // CT3: ma tran H2H (chieu 1 CLB vs CLB, chieu 2 HLV vs HLV tai CLB hien tai; chieu 3 chua co nguon)
    const hm = h2hContextFor(base.h2h_history as never, hid, aid, resolveAny, coachOf.get(hid)?.coach_since ?? home.coach_since, coachOf.get(aid)?.coach_since ?? away.coach_since, careerOf(career, coachOf.get(hid)?.head_coach, coachOf.get(aid)?.head_coach));
    if (hm) ctx.h2h = { home: hm.home, away: hm.away };
    // CT5: SP_Edge cong thang vao xG baseline, kep +-0.25 moi ben
    let sp: { home: SetPieceTeam; away: SetPieceTeam } | null = null;
    if (d.setPieces) { try { sp = await d.setPieces(hid, aid, league, ko.toISOString()); } catch { sp = null; } }
    // xG that (team_xg_history): du CA HAI doi thi thay ban thang; thieu SP_Edge tu nguon khac thi lay SP_xG
    ctx.xg = { home: lastXg(xgGames, hid, ko.toISOString()), away: lastXg(xgGames, aid, ko.toISOString()), all: xgGames };
    // Elo hai doi cua tran sap da = moc hieu chinh cho doi thu KHONG cung giai (cup, chau Au). Doi thu thieu Elo: coi la hang duoi (cup trong nuoc) = Elo TB giai cao nhat cua nuoc do - 100.
    // Nuoc cua CLB: theo giai noi dia dang tinh, hoac the giai noi dia cua CLB (clubs.competition_tags). CLB thieu Elo -> Elo TB giai cao nhat cua nuoc do (C1/C2/C3 cung vay).
    const NATION: Record<string, string> = { EPL: "England", LALIGA: "Spain", SERIE_A: "Italy", BUNDESLIGA: "Germany", LIGUE_1: "France" };
    const nationOf = (c: { competition_tags?: string[] }): string | null => (c.competition_tags ?? []).map((t) => NATION[t]).find(Boolean) ?? null;
    const nation = NATION[league] ?? null;
    const he = d.elo ? d.elo.get(home.club_name) ?? d.elo.estimateTier(nation ?? nationOf(home), 0) : null, ae = d.elo ? d.elo.get(away.club_name) ?? d.elo.estimateTier(nation ?? nationOf(away), 0) : null;
    const unknownOpp: string[] = [];
    if (d.elo && he !== null && ae !== null) {
      ctx.eloRef = (he + ae) / 2;
      // Nuoc cua doi lay tu bang Elo (cot nuoc cua CLB da ghep), khong ghep duoc thi lay nuoc cua giai.
      const withElo = (rows: XgGame[], team: string): XgGame[] => rows.map((r) => {
        if (!r.opponent) return r;
        const known = d.elo!.get(r.opponent);
        if (known !== null) return { ...r, oppElo: known };
        unknownOpp.push(r.opponent);
        return { ...r, oppElo: d.elo!.estimateTier(d.elo!.countryOf(team) ?? nation, 1) };
      });
      ctx.xg = { home: withElo(ctx.xg.home, home.club_name), away: withElo(ctx.xg.away, away.club_name), all: ctx.xg.all };
    }
    if (!sp) { const xh = xgSetPiece(ctx.xg.home), xa = xgSetPiece(ctx.xg.away); if (xh && xa) sp = { home: xh, away: xa }; }
    if (sp) ctx.spEdge = spEdge(sp.home, sp.away);
    if (sp) base.setpiece_xg_xga_stat = sp;   // CT5: GD3 doc lai de danh dau SP_Edge
    // Giai noi dia co xG cua ca hai doi: dung xG that, bo qua nhanh Elo (CT1 tren xG, CT2 theo loi the san cua giai).
    // LOI TRUOC DAY: d.minGames khong co mac dinh (undefined) nen `length >= undefined` luon sai -> nhanh xG that KHONG BAO GIO chay, moi tran deu goals_based.
    if (model && enoughXg(ctx.xg, d.minGames)) {
      pred = predictWithModel(model, hid, aid, d.minGames, ctx, ko.toISOString().slice(0, 10));
      if (pred) payload.ct1 = { basis: "xG that (team_xg_history)", games: [pred.nHome, pred.nAway], ...(ctx.eloRef !== undefined ? { eloHome: he, eloAway: ae, refElo: ctx.eloRef } : {}), ...(unknownOpp.length ? { eloEstimated: [...new Set(unknownOpp)] } : {}) };
    }
    // CT1: 10 tran gan nhat o moi dau truong + Elo, CA 8 GIAI. Thieu / duoi 6 tran van tinh (co ve gia tri tham chieu theo Elo), danh dau partial.
    const form = forms.get(base) ?? { home: [], away: [] };
    const stats = model?.ls ?? pooled;   // chi dung so lieu that; khong co thi de trong (D1), khong dung gia tri mac dinh
    const statsFrom = model ? "giai" : "gop cac tran phong do";
    if (d.elo && !pred) {
      const got = stats ? predictFromForm(form, he!, ae!, d.elo, stats, ctx) : null;
      if (!stats) why = "chua co tran phong do nao de tinh trung binh ban thang (" + why + ")";
      // Noi dia: phong do chua du ma co du tran trong giai thi dung cac tran trong giai (nhu truoc).
      const inLeague = got?.partial && model ? predictWithModel(model, hid, aid, d.minGames, ctx, ko.toISOString().slice(0, 10)) : null;
      if (inLeague) { pred = inLeague; payload.ct1 = { basis: "chi cac tran trong giai", why }; }
      else if (got) {
        pred = got.pred;
        payload.ct1 = { basis: got.partial ? "phong do chua du 6 tran: co ve gia tri tham chieu theo Elo + trung binh ban thang" : "10 tran moi dau truong", partial: got.partial, statsFrom, ...(got.partial ? { why } : {}), eloAsOf: d.elo.asOf, eloHome: he, eloAway: ae, refElo: got.refElo, games: [pred.nHome, pred.nAway], eloEstimated: got.estimated };
      }
    }
    // Khong co bang Elo: 5 giai noi dia van tinh duoc tu cac tran trong giai.
    if (!pred && model) { pred = predictWithModel(model, hid, aid, d.minGames, ctx, ko.toISOString().slice(0, 10)); if (pred && d.elo) payload.ct1 = { basis: "chi cac tran trong giai", why }; }
    if (pred) {
      payload.dc_rho = DC_RHO;   // truy vet: rho Dixon-Coles da dung cho tran nay (de doi chieu khi backtest/doi rho)
      if (hm) { fm.h2h3d.applied++; payload.h2h3d = { mgrCareer: hm.dims.mgrCareer, netDiff: hm.netDiff, mgrCurrent: hm.mgrCurrent, impact: hm.impact, homeFactor: hm.home, awayFactor: hm.away, dims: hm.dims }; } else fm.h2h3d.none++;
      if (sp) { fm.spEdge.applied++; payload.spEdge = { edge: ctx.spEdge, homeAdj: pred.adj?.spHome, awayAdj: pred.adj?.spAway }; } else fm.spEdge.none++;
    }
    if (pred) {
      Object.assign(base, {
        xg_home_baseline: pred.lambdaHome, xg_away_baseline: pred.lambdaAway,
        poisson_home_win_prob: pred.homePct, poisson_draw_prob: pred.drawPct, poisson_away_win_prob: pred.awayPct,
        xg_source: pred.source, data_status: OK_STATUS,
      });
      report.withProbabilities++;
    } else {
      // Thieu du lieu thi de trong, khong dien so thay the (D1).
      Object.assign(base, { xg_source: null, data_status: MISSING });
      report.skipped.push({ fixture: label, reason: why });
    }
    if (flags.length) payload.flags = flags;
    if (Object.keys(payload).length) base.baseline_payload = payload;
  }
  report.formulas = fm;
  // Gia hien tai phai ghi SAU baseline_scans: tracking_snapshots co khoa ngoai toi match_id.
  const current: { title: string; row: Record<string, unknown> }[] = [];
  if (d.odds && baselineRows.length) {
    const rep = { filled: 0, missing: 0, stoppedEarly: null as string | null, missingMatches: [] as string[], reasons: [] as string[] };
    const source = d.odds as { whyNoOdds?: (home: string, away: string, kickoffUtc: string) => Promise<string> };
    const budget = await ApiBudget.create(d.repo, d.odds, d.now, d.dailyLimit, 0);
    const loc = new FixtureLocator(d.repo, d.odds, matcher, d.season, budget);
    for (const row of baselineRows) {
      if (rep.stoppedEarly) { rep.missing++; rep.missingMatches.push(String(row.match_title ?? row.match_id)); continue; }
      try {
        const fx = await loc.locate(row as unknown as BaselineRow);
        const books = fx ? await loc.oddsFor(row as unknown as BaselineRow, fx.provider_fixture_id) : null;
        const o = books ? pickOpeningOdds(books) : null;
        if (o) { Object.assign(row, openingColumns(o, d.now.toISOString())); rep.filled++;
          if (o.now) current.push({ title: String(row.match_title), row: { match_id: row.match_id, kickoff_time_gmt7: row.kickoff_time_gmt7, league_name: row.league_name, match_title: row.match_title, ...currentColumns(o.now), tracking_updated_at: d.now.toISOString() } });
        } else {
          rep.missing++; rep.missingMatches.push(String(row.match_title ?? row.match_id));
          let why = "khong tim thay tran trong lich cua nguon kèo";
          if (fx) why = (await source.whyNoOdds?.(fx.home_name, fx.away_name, fx.kickoff_utc).catch((x) => `khong chan doan duoc: ${String(x)}`)) || "khong ro";
          rep.reasons.push(`${String(row.match_title)}: ${why}`);
        }
      } catch (e) {
        if (e instanceof OutOfBudget || (e instanceof ProviderError && (e.kind === "plan" || e.kind === "auth" || e.kind === "rate"))) { rep.stoppedEarly = (e as Error).message; rep.missing++; rep.missingMatches.push(String(row.match_title ?? row.match_id)); }
        else { rep.missing++; rep.missingMatches.push(String(row.match_title ?? row.match_id)); rep.reasons.push(`${String(row.match_title)}: LOI ${String(e)}`); try { await d.repo.recordError("E-13", String(row.match_id), "G1", { message: String(e) }); } catch { /* bo qua */ } }
      }
    }
    report.openingOdds = rep;
    await flushUsage(d.repo, [d.odds], d.now);
  }
  await d.repo.upsertBaseline(baselineRows);
  for (const c of current)
    await d.repo.upsertTracking([c.row]).catch((x) => report.openingOdds?.reasons.push(`${c.title}: khong ghi duoc gia hien tai: ${String(x)}`));
  // Phong do 5 tran (T/H/B + ban thang/thua TB) cho o "Phong do 5 tran gan nhat" cua giao dien. Dung chinh du lieu LiveScore da tai o tren, khong goi them nguon.
  if (d.repo.upsertSideForm) {
    const sideRows: Record<string, unknown>[] = [];
    for (const { base } of pend) {
      const f = forms.get(base), h = f ? sideFormOf(f.home) : null, a = f ? sideFormOf(f.away) : null;
      if (!h && !a) { report.sideForm = { written: report.sideForm?.written ?? 0, missing: (report.sideForm?.missing ?? 0) + 1 }; continue; }
      // Chi dua cot cua doi co du lieu: doi thieu thi giu nguyen gia tri cu trong DB.
      sideRows.push({ match_id: String(base.match_id),
        ...(h ? { form_home: h.results, form_home_gf: h.gf, form_home_ga: h.ga } : {}),
        ...(a ? { form_away: a.results, form_away_gf: a.gf, form_away_ga: a.ga } : {}) });
    }
    try { await d.repo.upsertSideForm(sideRows); report.sideForm = { written: (report.sideForm?.written ?? 0) + sideRows.length, missing: report.sideForm?.missing ?? 0 }; }
    catch (e) { report.sideForm = { written: 0, missing: report.sideForm?.missing ?? 0, error: String(e) }; report.providerFailures.push(`match_side_markets(form): ${String(e)}`); }   // thieu migration/bang: khong lam hong GD1
  }
  // Keo the (Total Cards) tu API -> match_side_markets.card_*. Goi tuan tu tung tran (nguon tu chan thi tu ngung); chi ghi tran co dong chinh hop le.
  if (d.cardOdds && d.repo.upsertSideForm && pend.length) {
    const rep: NonNullable<BaselineReport["cardOdds"]> = { written: 0, missing: 0, reasons: [] };
    const aliases = Object.entries(await d.repo.loadAliases().catch(() => ({} as Record<string, string>)));
    const namesOf = (c: ClubRef): string[] => [...new Set([c.club_name, ...aliases.filter(([, id]) => id === c.club_id).map(([a]) => a)])];
    const cardRows: Record<string, unknown>[] = [], hcpRows: Record<string, unknown>[] = [];
    // Tran da co keo the (chay GD1 lai) thi khong goi API nua.
    const done = new Set(await d.repo.loadCardFilled?.(pend.map((p) => String(p.base.match_id))).catch(() => []) ?? []);
    const todo = pend.filter((p) => !done.has(String(p.base.match_id)));
    d.cardPrepare?.(todo.map((p) => p.league));
    for (const { base, league, home, away } of todo) {
      let r: Awaited<ReturnType<NonNullable<BaselineDeps["cardOdds"]>>>;
      try { r = await d.cardOdds({ league, home: namesOf(home), away: namesOf(away) }); }
      catch (e) { r = { lines: [], main: null, bookmaker: null, url: null, why: [String(e)] }; }
      if (!r.main && !r.hcp) { rep.missing++; if (rep.reasons.length < 10) rep.reasons.push({ match: String(base.match_title), why: r.why.join("; ") || "khong co keo the" }); continue; }
      // Moi loai keo ghi rieng: upsert PostgREST can cac dong cung bo cot.
      const id = String(base.match_id);
      if (r.main) cardRows.push({ match_id: id, card_ou_line: r.main.line, card_odds_over: r.main.a, card_odds_under: r.main.b });
      if (r.hcp) hcpRows.push({ match_id: id, card_handicap_line: r.hcp.line, card_odds_home: r.hcp.a, card_odds_away: r.hcp.b });
    }
    try {
      if (cardRows.length) await d.repo.upsertSideForm(cardRows);
      if (hcpRows.length) await d.repo.upsertSideForm(hcpRows);
      rep.written = new Set([...cardRows, ...hcpRows].map((x) => x.match_id)).size;
    }
    catch (e) { rep.written = 0; rep.missing += cardRows.length; rep.error = String(e); report.providerFailures.push(`match_side_markets(card): ${String(e)}`); }
    report.cardOdds = rep;
  }
  await d.repo.logScans(baselineRows.map((b) => ({ match_id: String(b.match_id), stage: "G1", ok: b.data_status === OK_STATUS, note: String(b.data_status) })));
  report.baselines = baselineRows.length;
  await flushUsage(d.repo, d.providers, d.now);
  return report;
}
