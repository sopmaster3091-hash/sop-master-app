// GD4a: 15 phut sau khi tran ket thuc, ghi ti so that va ket qua du doan 1X2. xG chinh thuc de GD4b.
import { ClubMatcher } from "../clubMatch.ts";
import { matchIdFromClubIds } from "../../engine/index.ts";
import type { FixtureProvider, LeagueCode } from "../providers/types.ts";
import { fetchFixtures, flushUsage } from "./providers.ts";
import { toFixtureRow } from "../repo.ts";
import { settleSingles } from "./settlement.ts";
import type { Repo } from "../repo.ts";

export const FINISH_AFTER_MIN = 105;      // 90 phut + nghi + bu gio; chi de quyet dinh co nen hoi nguon hay chua
export const LOOKBACK_HOURS = 48;

export interface ResultsDeps { repo: Repo; providers: FixtureProvider[]; now: Date; season: string }
export interface ResultsReport { pending: number; audited: number; leaguesPolled: string[]; notFinalYet: number }

export async function runResults(d: ResultsDeps): Promise<ResultsReport> {
  const from = new Date(d.now.getTime() - LOOKBACK_HOURS * 3600 * 1000).toISOString();
  const to = new Date(d.now.getTime() - FINISH_AFTER_MIN * 60 * 1000).toISOString();
  const baselines = await d.repo.baselinesSince(from.replace("Z", "+00:00"), to.replace("Z", "+00:00"));
  const done = await d.repo.auditedMatchIds(baselines.map((b) => b.match_id));
  const pending = baselines.filter((b) => !done.has(b.match_id));
  const report: ResultsReport = { pending: pending.length, audited: 0, leaguesPolled: [], notFinalYet: 0 };
  if (pending.length === 0) return report;

  const clubs = await d.repo.loadClubs();
  const matcher = new ClubMatcher(clubs, await d.repo.loadAliases());
  const leagues = [...new Set(pending.map((b) => b.league_code))] as LeagueCode[];
  const finalByMatchId = new Map<string, { gh: number; ga: number }>();

  for (const league of leagues) {
    const res = await fetchFixtures(d.providers, league, d.season);
    report.leaguesPolled.push(league);
    const rows = res.fixtures.map((f) => toFixtureRow(f, matcher.match(f.homeName, league), matcher.match(f.awayName, league)));
    await d.repo.upsertFixtures(rows);
    for (const r of rows) {
      if (r.status === "FT" && r.home_club_id && r.away_club_id && r.goals_home != null && r.goals_away != null)
        finalByMatchId.set(matchIdFromClubIds(new Date(r.kickoff_utc), league, r.home_club_id, r.away_club_id), { gh: r.goals_home, ga: r.goals_away });
    }
  }

  // Tat toan Tang 1/2 ngay o 4a de phanh von trong ngay co so lieu (xien va phan con lai de 4b)
  const locks = new Map((await d.repo.lockinsFor(pending.map((b) => b.match_id))).map((l) => [l.match_id, l]));
  const audits: Record<string, unknown>[] = [];
  const outcomes: Record<string, unknown>[] = [];
  for (const b of pending) {
    const fin = finalByMatchId.get(b.match_id);
    if (!fin) { report.notFinalYet++; continue; }
    audits.push({
      match_id: b.match_id, match_order: b.match_order, league_name: b.league_name, match_title: b.match_title,
      ft_score_actual: `${fin.gh}-${fin.ga}`, audit_verified: true, audit_timestamp: d.now.toISOString(),
      ...pnlFields(settleSingles(locks.get(b.match_id), fin.gh, fin.ga)),
    });
    const ph = Number(b.poisson_home_win_prob), pd = Number(b.poisson_draw_prob), pa = Number(b.poisson_away_win_prob);
    if ([ph, pd, pa].every((x) => Number.isFinite(x) && x > 0)) {
      const pick = ph >= pd && ph >= pa ? "HOME" : pa >= pd ? "AWAY" : "DRAW";
      const actual = fin.gh > fin.ga ? "HOME" : fin.gh < fin.ga ? "AWAY" : "DRAW";
      outcomes.push({
        match_id: b.match_id, market: "1X2", selection: pick, model_prob: Math.max(ph, pd, pa) / 100,
        result: pick === actual ? "WIN" : "LOSE", settled_at: d.now.toISOString(),
      });
    }
  }
  await d.repo.upsertAudits(audits);
  await d.repo.upsertOutcomes(outcomes);
  await d.repo.logScans(audits.map((a) => ({ match_id: String(a.match_id), stage: "G4A", ok: true })));
  report.audited = audits.length;
  await flushUsage(d.repo, d.providers, d.now);
  return report;
}

function pnlFields(s: ReturnType<typeof settleSingles>): Record<string, unknown> {
  return s.results.length === 0 ? {} : { tier1_result_pnl: s.tier1, tier2_result_pnl: s.tier2, net_pnl_coin: (s.tier1 ?? 0) + (s.tier2 ?? 0) };
}
