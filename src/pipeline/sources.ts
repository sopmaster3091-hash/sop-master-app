// Chon nguon du lieu theo bien moi truong DATA_SOURCE: "apifootball" (mac dinh, nhu cu) hoac "free" (LiveScore + ESPN + SportAPI).
import { ApiFootball } from "../providers/apiFootball.ts";
import { AuditSources } from "../providers/auditSources.ts";
import { BongdaInfo, bongdaUrls } from "../providers/bongdaInfo.ts";
import { EspnOdds } from "../providers/espnOdds.ts";
import { FreeSources } from "../providers/freeSources.ts";
import { LiveScore } from "../providers/liveScore.ts";
import { SportApi } from "../providers/sportApi.ts";
import type { FixtureProvider, OddsProvider } from "../providers/types.ts";
import type { H2HSource } from "./h2h.ts";

export interface SourceEnv { DATA_SOURCE?: string; API_FOOTBALL_KEY?: string; SPORTAPI_KEY?: string; API_FOOTBALL_DAILY_LIMIT?: string; BONGDAINFO?: string; BONGDAINFO_UTC_OFFSET?: string; BONGDAINFO_URL?: string; BONGDAINFO_URLS?: string; BONGDAINFO_CUP_IDS?: string; BONGDAINFO_FEED?: string }
export type Source = OddsProvider & FixtureProvider;

export const isFree = (e: SourceEnv): boolean => (e.DATA_SOURCE ?? "").trim().toLowerCase() === "free";

/** GD1 (keo mo cua), GD2, GD3: lich + doi hinh + keo. Moi giai doan tao ban rieng de ghi dung so luot. */
/** BongdaInfo (kèo + lich phu): BAT mac dinh, tat bang BONGDAINFO=0. Gio showtime la UTC (BONGDAINFO_UTC_OFFSET chi de chinh neu trang doi). */
export function bongdaFeed(e: SourceEnv, fetchImpl: typeof fetch = fetch): BongdaInfo | null {
  if (e.BONGDAINFO === "0") return null;
  const bd = new BongdaInfo(fetchImpl, bongdaUrls(e), undefined, Number(e.BONGDAINFO_UTC_OFFSET) || 0);
  bd.useFeed = e.BONGDAINFO_FEED !== "0";   // kenh du lieu that (bf_*.js + runOddsData), tat bang BONGDAINFO_FEED=0
  return bd;
}

export function liveSource(e: SourceEnv, fetchImpl?: typeof fetch): Source | null {
  if (isFree(e)) { const bd = bongdaFeed(e, fetchImpl); return new FreeSources(new LiveScore(fetchImpl), new EspnOdds(fetchImpl), bd ? [bd] : []); }
  return e.API_FOOTBALL_KEY ? new ApiFootball(e.API_FOOTBALL_KEY, fetchImpl) : null;
}
/** GD4b: ket qua, su kien, phut thi dau, xG. */
export function auditSource(e: SourceEnv, fetchImpl?: typeof fetch): Source | null {
  if (isFree(e)) return e.SPORTAPI_KEY ? new AuditSources(new SportApi(e.SPORTAPI_KEY, fetchImpl), new LiveScore(fetchImpl)) : null;
  return e.API_FOOTBALL_KEY ? new ApiFootball(e.API_FOOTBALL_KEY, fetchImpl) : null;
}
/** GD1: lich su doi dau (chi khi co khoa SportAPI). */
export function h2hSource(e: SourceEnv, fetchImpl?: typeof fetch): (H2HSource & { quota(): { remaining: number | null; used: number } }) | undefined {
  return e.SPORTAPI_KEY ? new SportApi(e.SPORTAPI_KEY, fetchImpl) : undefined;
}
/** Han muc ngay: nguon mien phi khong bi tinh tien theo luot nen de cao hon; API-Football goi Free la 100. */
export const dailyLimitOf = (e: SourceEnv, freeDefault: number): number => Number(e.API_FOOTBALL_DAILY_LIMIT) || (isFree(e) ? freeDefault : 100);
