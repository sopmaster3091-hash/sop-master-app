// Quet trong ngay: (1) cap nhat gia hien tai cho tran con xa gio da (moi gio 1 lan), (2) luu moneyway. Nguon mien phi, loi thi bo qua.
import { ARB_PAGES, CS_COLUMNS, findArbRow, parseArbworld } from "../providers/arbworld.ts";
import type { ArbRow } from "../providers/arbworld.ts";
import { buildConsensus } from "./oddsAnalysis.ts";
import { hongKong } from "./openingOdds.ts";
import { marketSignals, openMarketPoint, smartText } from "./marketFlow.ts";
import { pickStage, SNAPSHOT_STAGE, WINDOW_MIN } from "./tracking.ts";
import { ClubMatcher } from "../clubMatch.ts";
import { flushUsage } from "./providers.ts";
import { ApiBudget } from "./apiBudget.ts";
import { FixtureLocator } from "./fixtureLocator.ts";
import { supabaseAuthHeaders } from "../keys.ts";

export async function runMoneyway(d: { repo: any; url: string; key: string; now: Date; fetchImpl?: typeof fetch; log?: (s: string) => void }): Promise<number> {
  const f = d.fetchImpl ?? fetch.bind(globalThis), log = d.log ?? console.log;
  const rows = await d.repo.baselinesSince(d.now.toISOString(), new Date(d.now.getTime() + 30 * 3600000).toISOString());
  if (!rows.length) return 0;
  const page = async (url: string, n: number): Promise<ArbRow[]> => {
    try {
      const r = await f(url, { headers: { "user-agent": "Mozilla/5.0 (Linux; Android 13) Chrome/131.0 Mobile Safari/537.36" }, signal: AbortSignal.timeout(20000) });
      const out = r.ok ? parseArbworld(await r.text(), n) : [];
      log(`Moneyway ${url.split("/").pop()}: HTTP ${r.status}, doc duoc ${out.length} dong`);
      return out;
    } catch (x) { log(`Moneyway: loi tai trang: ${x instanceof Error ? x.message : x}`); return []; }
  };
  const x12 = await page(ARB_PAGES.x12, 3), ou = await page(ARB_PAGES.ou25, 2);
  const cs = await page(ARB_PAGES.cs, CS_COLUMNS.length);
  if (!x12.length && !ou.length && !cs.length) return 0;
  const clubs = await d.repo.loadClubs(), aliases = Object.entries(await d.repo.loadAliases() as Record<string, string>);
  const namesOf = (own: string): string[] => {
    const c = clubs.find((x: any) => x.club_name === own || x.club_id === own);
    return [own, ...(c ? [c.club_name, ...aliases.filter(([, id]) => id === c.club_id).map(([a]) => a)] : [])];
  };
  const out: Record<string, unknown>[] = [], scores: Record<string, unknown>[] = [];
  for (const b of rows) {
    const h = namesOf(String(b.home_team)), a = namesOf(String(b.away_team));
    const p = findArbRow(x12, h, a), q = findArbRow(ou, h, a), t = findArbRow(cs, h, a);
    if (t) scores.push({ match_id: b.match_id, source: "arbworld", captured_at: d.now.toISOString(), total_matched: t.total, scores: CS_COLUMNS.map((score, i) => ({ score, odds: t.odds[i], pct: t.pct[i] })) });
    if (!p && !q) { log(`Moneyway: khong ghep duoc ${b.match_title}`); continue; }
    const base = { match_id: b.match_id, source: "arbworld", captured_at: d.now.toISOString(),
      total_matched: p?.total ?? null, pct_home: p?.pct[0] ?? null, pct_draw: p?.pct[1] ?? null, pct_away: p?.pct[2] ?? null,
      total_ou: q?.total ?? null, pct_under: q?.pct[0] ?? null, pct_over: q?.pct[1] ?? null };   // cot arbworld: Under roi Over
    const g = pickStage((new Date(b.kickoff_time_gmt7).getTime() - d.now.getTime()) / 60000);
    out.push({ ...base, stage: g ? SNAPSHOT_STAGE[g] : "DAY" });
  }
  if (scores.length) {   // bang gia ty so (Tang 4). Loi (chua co bang) khong lam hong moneyway.
    const r = await f(`${d.url.replace(/\/$/, "")}/rest/v1/correct_score_odds?on_conflict=match_id,source`, { method: "POST", headers: { ...supabaseAuthHeaders(d.key), "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(scores) });
    log(r.ok ? `Ty so: da luu ${scores.length} tran` : `Ty so: khong luu duoc (HTTP ${r.status})`);
  }
  if (!out.length) return 0;
  const post = (body: unknown, resolution: string) => f(`${d.url.replace(/\/$/, "")}/rest/v1/moneyway_snapshots?on_conflict=match_id,stage,source`, { method: "POST", headers: { ...supabaseAuthHeaders(d.key), "content-type": "application/json", prefer: `resolution=${resolution},return=minimal` }, body: JSON.stringify(body) });
  const r1 = await post(out.map((r) => ({ ...r, stage: "G1" })), "ignore-duplicates"), r2 = await post(out, "merge-duplicates");   // G1 = moc dau, khong ghi de
  if (!r1.ok || !r2.ok) throw new Error(`luu moneyway: ${r1.status}/${r2.status}`);
  return out.length;
}

/** Tran con hon 180 phut (truoc cua so GD2): cap nhat gia hien tai + Smart Money theo gia mo. */
export async function runDayRefresh(d: { repo: any; odds: any; now: Date; season: string; dailyLimit: number }): Promise<number> {
  const at = (min: number) => new Date(d.now.getTime() + min * 60000).toISOString();
  const rows = await d.repo.baselinesSince(at(WINDOW_MIN.maxBeforeKickoff + 1), at(24 * 60));
  if (!rows.length) return 0;
  const budget = await ApiBudget.create(d.repo, d.odds, d.now, d.dailyLimit, 0);
  const loc = new FixtureLocator(d.repo, d.odds, new ClubMatcher(await d.repo.loadClubs(), await d.repo.loadAliases()), d.season, budget);
  let n = 0;
  for (const b of rows) {
    try {
      const fx = await loc.locate(b); if (!fx) continue;
      const books = await loc.oddsFor(b, fx.provider_fixture_id); if (!books) continue;
      const c = buildConsensus(books);
      if (c.handicap === null && c.overunder === null && c.probs === null) continue;
      const flow = (await d.repo.marketMoney?.(b.match_id).catch(() => null)) ?? null;
      const s = marketSignals(openMarketPoint(b), { handicap: c.handicap, oddsHome: c.oddsHome, oddsAway: c.oddsAway, overunder: c.overunder, oddsOver: c.oddsOver, oddsUnder: c.oddsUnder, homeProb: c.probs?.home ?? null, awayProb: c.probs?.away ?? null }, flow);
      const text = smartText(s);
      await d.repo.upsertTracking([{ match_id: b.match_id, kickoff_time_gmt7: b.kickoff_time_gmt7, league_name: b.league_name, match_title: b.match_title,
        handicap_current: c.handicap, overunder_current: c.overunder,
        odds_1x2_home_current: c.x12Odds?.home ?? null, odds_1x2_draw_current: c.x12Odds?.draw ?? null, odds_1x2_away_current: c.x12Odds?.away ?? null,
        odds_home_current: hongKong(c.oddsHome), odds_away_current: hongKong(c.oddsAway), odds_over_current: hongKong(c.oddsOver), odds_under_current: hongKong(c.oddsUnder),
        ...(text ? { smart_money_signal: text } : {}), tracking_updated_at: d.now.toISOString() }]);
      n++;
    } catch (x) { console.log(`Cap nhat gia ${b.match_title}: ${x instanceof Error ? x.message : x}`); }
  }
  await flushUsage(d.repo, [d.odds], d.now);
  return n;
}
