import { test } from "node:test";
import assert from "node:assert/strict";
import { runBaseline } from "../src/pipeline/baseline.ts";
import { FootballData } from "../src/providers/footballData.ts";
import { EloTable } from "../src/pipeline/elo.ts";
import { CLUBS, MemoryRepo, epLeagueRaw } from "./helpers.ts";

const NOW = new Date("2026-12-05T23:00:00Z");
const upcoming = [{ id: 9001, utcDate: "2026-12-06T12:30:00Z", status: "TIMED", homeTeam: { name: "Arsenal FC" }, awayTeam: { name: "Everton FC" }, score: { fullTime: { home: null, away: null } } }];
const fdFetch = (map: Record<string, unknown[]>): typeof fetch => (async (url: string) => new Response(JSON.stringify({ matches: map[/competitions\/(\w+)\//.exec(String(url))?.[1] ?? ""] ?? [] }), { status: 200 })) as never;
const elo = new EloTable({ asOf: "x", clubs: [["ENG", "Arsenal", 2000], ["ENG", "Everton", 1600]] });

test("GD1: ghi dong the chinh vao match_side_markets (card_ou_line/over/under) va bao cao; thieu keo thi bao ly do, khong ghi", async () => {
  const run = async (cardOdds: never) => {
    const repo = new MemoryRepo(CLUBS) as MemoryRepo & { side: Record<string, unknown>[]; upsertSideForm?: (r: Record<string, unknown>[]) => Promise<void> };
    repo.side = []; repo.upsertSideForm = async (rows) => { repo.side.push(...rows); };
    const rep = await runBaseline({ repo, providers: [new FootballData("t", fdFetch({ PL: [...epLeagueRaw(), ...upcoming] }))], now: NOW, leagues: ["EPL"], season: "2026", elo, cardOdds } as never);
    return { repo, rep };
  };
  const ok = await run((async (m: { home: string[]; away: string[] }) => {
    assert.ok(m.home.includes("Arsenal") && m.away.includes("Everton"));
    return { lines: [], main: { line: 4.5, a: 1.9, b: 1.9 }, bookmaker: "pinnacle", url: "u", why: [] };
  }) as never);
  assert.deepEqual(ok.repo.side.find((r) => "card_ou_line" in r), { match_id: "20261206_EPL_arsenal_everton", card_ou_line: 4.5, card_odds_over: 1.9, card_odds_under: 1.9 });
  assert.deepEqual([ok.rep.cardOdds?.written, ok.rep.cardOdds?.missing], [1, 0]);

  const none = await run((async () => ({ lines: [], main: null, bookmaker: null, url: null, why: ["nguon loi"] })) as never);
  assert.ok(!none.repo.side.some((r) => "card_ou_line" in r));
  assert.deepEqual([none.rep.cardOdds?.written, none.rep.cardOdds?.missing, none.rep.cardOdds?.reasons[0].why], [0, 1, "nguon loi"]);

  const boom = await run((async () => { throw new Error("mang loi"); }) as never);
  assert.equal(boom.rep.cardOdds?.missing, 1); assert.equal(boom.rep.baselines, 1, "loi nguon khong lam hong GD1");
});
