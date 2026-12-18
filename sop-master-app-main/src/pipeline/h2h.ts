// H2H theo cap CLB: lan dau gap cap do thi lay 5 tran tu SportAPI (LiveScore bo sung neu thieu) roi luu vao bang h2h_pairs; tu do ve sau GD1 chi doc CSDL, khong goi nguon nua.
// GD4b cong them ket qua moi khi tran ket thuc. Moi tran trong lich su ghi ro DOI NHA / DOI KHACH cua chinh tran do (home, away), nen cung mot cap
// nhung dao san van hien dung ai da choi san nha. Thieu thi de trong, khong dien thay (D1).
import type { TeamForm } from "./form.ts";
import { ProviderError } from "../providers/types.ts";
import type { H2HItem, LeagueCode, NormFixture } from "../providers/types.ts";
import { sameFixture } from "../providers/nameMatch.ts";
import type { BaselineRow, Repo } from "../repo.ts";

export const H2H_KEEP = 5;
export const H2H_YEARS = 3;
/** Chi hien cac tran trong 3 nam gan nhat; co bao nhieu ghi bay nhieu. */
export function recentH2H(items: H2HItem[], now = new Date()): H2HItem[] {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - H2H_YEARS);
  return items.filter((x) => x.date >= from.toISOString().slice(0, 10));
}

export interface H2HSource {
  fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]>;
  teamIdsFor(ids: string[]): Promise<Map<string, { home: number; away: number }>>;
  headToHead(homeTeamId: number, awayTeamId: number, last?: number): Promise<H2HItem[]>;
  quota(): { remaining: number | null; used: number };
}
/** Nhanh bo sung (LiveScore): chi hoi khi SportAPI thieu, loi hoac khong co khoa. */
export interface H2HSupplement {
  fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]>;
  /** null = khong co duong dan H2H nao dung. */
  headToHead(fx: NormFixture, last?: number): Promise<H2HItem[] | null>;
  /** 10 tran gan nhat cua hai doi (CT1). */
  form?(fx: NormFixture): Promise<TeamForm | null>;
  /** Ten trong tai (CT10) tu trang tran da tai; null neu chua cong bo/khong tim thay. */
  referee?(fx: NormFixture): Promise<string | null>;
}

/** Tim dung tran o nguon bo sung (theo ma CLB, hoac ten + gio da). null = khong tim ra duy nhat mot tran. */
export async function locateExtra(row: Record<string, unknown>, extra: H2HSupplement, season: string, resolveClub?: ClubResolver): Promise<NormFixture | null> {
  const ko = String(row.kickoff_time_gmt7), league = row.league_code as LeagueCode;
  const list = await extra.fixturesOnDate(league, season, new Date(ko).toISOString().slice(0, 10));
  const [hc, ac] = clubIdsOf(String(row.match_id));
  const near = (f: NormFixture) => Math.abs(Date.parse(f.kickoffUtc) - Date.parse(ko)) <= 3 * 3600000;
  let hits = resolveClub ? list.filter((f) => near(f) && resolveClub(f.homeName, league) === hc && resolveClub(f.awayName, league) === ac) : [];
  if (hits.length === 0) hits = list.filter((f) => sameFixture(f, { homeName: String(row.home_team), awayName: String(row.away_team), kickoffUtc: ko }));
  return hits.length === 1 ? hits[0] : null;
}
/** Ten CLB (cua nguon) -> ma CLB trong CSDL; null neu khong nhan ra. */
export type ClubResolver = (name: string, league: LeagueCode) => string | null;
export interface H2HReport { filled: number; missing: number; fromDb: number; fromApi: number; stoppedEarly: string | null }
export interface H2HRecord { items: H2HItem[]; source: string; updated_at?: string | null }
/** Cap chua co tran nao thi sau ngan nay ngay duoc hoi nguon lai. */
export const H2H_RETRY_DAYS = 30;

/** Hai ma CLB cuoi cua match_id (ma CLB chi gom chu thuong, so va dau gach noi). [doi nha, doi khach] */
export function clubIdsOf(matchId: string): [string, string] { const s = String(matchId).split("_"); return [s[s.length - 2], s[s.length - 1]]; }
/** Khoa cap: hai ma CLB xep ABC, noi bang "|". Mot cap mot dong, khong tach theo san; san nha/khach nam trong tung tran cua lich su. */
export const h2hKey = (matchId: string): string => clubIdsOf(matchId).slice().sort().join("|");
/** Da duoc seed tu nguon (khong can goi nguon nua). */
export const isSeeded = (r: H2HRecord | null | undefined): boolean =>
  !!r && (r.source.includes("api") || r.source.includes("livescore")) && (r.items.length > 0 || !r.updated_at || Date.now() - Date.parse(r.updated_at) < H2H_RETRY_DAYS * 86400_000);

/** Gop danh sach, bo trung: mot cap khong da hai tran cach nhau duoi 2 ngay (cac nguon co the lech 1 ngay do mui gio). Moi nhat truoc, toi da 5. Danh sach dau thang khi trung. */
export function mergeH2H(...lists: H2HItem[][]): H2HItem[] {
  const kept: H2HItem[] = [];
  for (const l of lists) for (const x of l) if (!kept.some((k) => Math.abs(Date.parse(k.date) - Date.parse(x.date)) <= 86400_000)) kept.push(x);
  return kept.sort((a, b) => b.date.localeCompare(a.date)).slice(0, H2H_KEEP);
}

/** Ghi h2h_history vao tung dong baseline. SportAPI la nguon chinh; LiveScore bo sung khi cap con duoi 5 tran. Moi nguon chi hoi mot lan cho moi cap. */
export async function fillH2H(rows: Record<string, unknown>[], src: H2HSource | undefined, season: string, repo: Repo, reserve = 20, extra?: H2HSupplement, resolveClub?: ClubResolver): Promise<H2HReport> {
  const rep: H2HReport = { filled: 0, missing: 0, fromDb: 0, fromApi: 0, stoppedEarly: null };
  let extraStopped = false;
  for (const row of rows) {
    const key = h2hKey(String(row.match_id));
    const rec = await repo.getH2H(key);
    const fresh = isSeeded(rec);
    const asked = { api: fresh && rec!.source.includes("api"), ls: fresh && rec!.source.includes("livescore") };
    let items = recentH2H(rec?.items ?? []);
    let called = false;
    const ko = String(row.kickoff_time_gmt7), day = new Date(ko).toISOString().slice(0, 10), league = row.league_code as LeagueCode;
    const target = { homeName: String(row.home_team), awayName: String(row.away_team), kickoffUtc: ko };
    const save = () => repo.saveH2H(key, items, [asked.api && "api", asked.ls && "livescore", "results"].filter(Boolean).join("+"));

    if (src && !asked.api && !rep.stoppedEarly) {
      try {
        const rem = src.quota().remaining;
        if (rem !== null && rem <= reserve) throw new ProviderError("sportapi", "rate", "sap het han muc SportAPI");
        const hits = (await src.fixturesOnDate(league, season, day)).filter((f) => sameFixture(f, target));
        const ids = hits.length === 1 ? (await src.teamIdsFor([hits[0].providerFixtureId])).get(hits[0].providerFixtureId) : undefined;
        if (ids) {
          items = recentH2H(mergeH2H(items, await src.headToHead(ids.home, ids.away, H2H_KEEP)));
          asked.api = true; called = true; rep.fromApi++;
          await save();
        }
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;
        if (e.kind === "auth" || e.kind === "rate" || e.kind === "plan") rep.stoppedEarly = e.message;
      }
    }

    if (extra && !asked.ls && !extraStopped && items.length < H2H_KEEP) {
      try {
        const fx = await locateExtra(row, extra, season, resolveClub);
        const got = fx ? await extra.headToHead(fx, H2H_KEEP) : null;
        if (got) {
          items = recentH2H(mergeH2H(items, got));      // SportAPI thang khi trung tran
          asked.ls = true; called = true; rep.fromApi++;
          await save();
        }
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;
        if (e.kind === "auth" || e.kind === "rate" || e.kind === "plan") extraStopped = true;
      }
    }

    if (!called && fresh) rep.fromDb++;
    // [] = da hoi nguon va khong co tran nao trong 3 nam; bo trong (null) = chua lay duoc du lieu. Giao dien ghi chu khac nhau.
    if (items.length) { row.h2h_history = items; rep.filled++; } else { rep.missing++; if (asked.api || asked.ls) row.h2h_history = []; }
  }
  return rep;
}

/** GD4b: tran vua ket thuc thi cong vao lich su cua cap do, ghi dung doi nha / doi khach cua tran nay. */
export async function recordResult(repo: Repo, b: BaselineRow, ftHome: number, ftAway: number): Promise<void> {
  const key = h2hKey(b.match_id);
  const rec = await repo.getH2H(key);
  const item: H2HItem = { date: new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10), home: b.home_team, away: b.away_team, score: `${ftHome}-${ftAway}`, competition: typeof b.league_name === "string" ? b.league_name : null };
  await repo.saveH2H(key, recentH2H(mergeH2H(rec?.items ?? [], [item])), rec?.source ?? "results");
}
