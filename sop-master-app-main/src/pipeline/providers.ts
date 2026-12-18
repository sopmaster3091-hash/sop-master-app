import { FootballData } from "../providers/footballData.ts";
import { ProviderError } from "../providers/types.ts";
import type { FixtureProvider, LeagueCode, NormFixture } from "../providers/types.ts";
import type { Repo } from "../repo.ts";

export interface ProviderEnv { FOOTBALL_DATA_TOKEN?: string }

/** Lich/ket qua theo mua: football-data.org (khac voi API-Football, du an da bo). */
export function buildProviders(env: ProviderEnv, fetchImpl: typeof fetch = fetch.bind(globalThis)): FixtureProvider[] {
  const list: FixtureProvider[] = [];
  if (env.FOOTBALL_DATA_TOKEN) list.push(new FootballData(env.FOOTBALL_DATA_TOKEN, fetchImpl));
  return list;
}

export interface FetchResult { fixtures: NormFixture[]; provider: string; failures: string[] }

/** Thu lan luot cac nha cung cap cho mot giai; loi plan/auth/rate thi chuyen sang nguon tiep theo. */
export async function fetchFixtures(providers: FixtureProvider[], league: LeagueCode, season: string): Promise<FetchResult> {
  const failures: string[] = [];
  for (const p of providers) {
    if (!p.covers(league)) { failures.push(`${p.name}: khong phu ${league}`); continue; }
    try {
      return { fixtures: await p.fixturesForSeason(league, season), provider: p.name, failures };
    } catch (e) {
      if (e instanceof ProviderError) { failures.push(e.message); continue; }
      throw e;
    }
  }
  return { fixtures: [], provider: "none", failures };
}

export async function flushUsage(repo: Repo, providers: FixtureProvider[], now: Date): Promise<void> {
  const day = now.toISOString().slice(0, 10); // ngay UTC
  for (const p of providers) await repo.bumpUsage(p.name, p.quota().used, day);
}
