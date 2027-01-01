// Cong thuc 6 (dac ta: 6_motivationTrigger.ts): Chi so Dong luc Boi canh & Live Standings Trigger, chay o GD2.
// Doc bang xep hang da luu trong Supabase (league_standings, cup_league_phase), tim doi thu dang canh tranh cung muc tieu
// (vo dich, top 4/ve C1, top 8 league phase, tru hang, tranh bi loai), roi xem ket qua gan nhat cua ho:
//   - dua top: doi thu "say chan" (khong thang) => x1.15 xG
//   - dua tru hang: doi thu nhom duoi thang => x1.20 xG
//   - tinh theo vong: doi thu chua da vong nay (doi nay da som) va cach moc <= 3 diem cung duoc bat he so
// Khoang cach diem <= 3: bat day du; xa hon van tinh (giam dan) neu doi con voi toi. Mua giai phai du so tran (xem engine/context.ts).
// Thieu du lieu thi he so 1.0 va ghi ro ly do, khong dien thay (D1).
import { MOTIVATION, motivationDetail } from "../../engine/index.ts";
import type { MotivationResult } from "../../engine/index.ts";
import type { BaselineRow, FixtureRow, LeagueCfg, Repo, StandingRow } from "../repo.ts";
import { clubIdsFromMatchId } from "./fixtureLocator.ts";

/** So tran moi doi trong league phase: C1 va C2 la 8, C3 (Conference League) chi 6. */
export const CUP_LEAGUE_PHASE_MATCHES: Record<string, number> = { C1: 8, C2: 8, C3: 6 };
export const RIVAL = { positionWindow: 2, pointWindow: 6, lookbackHours: 72, finishAfterMin: 105 } as const;

const DEFAULT_CFG: Record<string, LeagueCfg> = {
  EPL: { league_code: "EPL", team_count: 20, direct_relegation: 3, relegation_playoff: 0, is_cup: false, league_phase_teams: null },
  LALIGA: { league_code: "LALIGA", team_count: 20, direct_relegation: 3, relegation_playoff: 0, is_cup: false, league_phase_teams: null },
  SERIE_A: { league_code: "SERIE_A", team_count: 20, direct_relegation: 3, relegation_playoff: 0, is_cup: false, league_phase_teams: null },
  BUNDESLIGA: { league_code: "BUNDESLIGA", team_count: 18, direct_relegation: 2, relegation_playoff: 1, is_cup: false, league_phase_teams: null },
  LIGUE_1: { league_code: "LIGUE_1", team_count: 18, direct_relegation: 2, relegation_playoff: 1, is_cup: false, league_phase_teams: null },
  C1: { league_code: "C1", team_count: 36, direct_relegation: 0, relegation_playoff: 0, is_cup: true, league_phase_teams: 36 },
  C2: { league_code: "C2", team_count: 36, direct_relegation: 0, relegation_playoff: 0, is_cup: true, league_phase_teams: 36 },
  C3: { league_code: "C3", team_count: 36, direct_relegation: 0, relegation_playoff: 0, is_cup: true, league_phase_teams: 36 },
};

/** Cac moc xep hang: `top` = vi tri cuoi cung con trong vung muc tieu; `safe` = vi tri cuoi cung an toan; `total` = so tran cua giai doan. */
export interface RaceLines { top: number[]; safe: number | null; total: number; cup: boolean; teams: number }

export function raceLines(code: string, cfg: LeagueCfg | null): RaceLines {
  const c = cfg ?? DEFAULT_CFG[code] ?? null;
  if (!c) return { top: [], safe: null, total: 0, cup: false, teams: 0 };
  const teams = c.team_count ?? 0;
  if (c.is_cup) return { top: [8], safe: 24, total: CUP_LEAGUE_PHASE_MATCHES[code] ?? 8, cup: true, teams: teams || 36 };   // top 8 vao thang R16; vi tri 24 la nguong cuoi con playoff
  const danger = (c.direct_relegation ?? 0) + (c.relegation_playoff ?? 0);
  return { top: [1, 4], safe: danger > 0 ? teams - danger : null, total: teams > 1 ? 2 * (teams - 1) : 0, cup: false, teams };
}

export type Res = "W" | "D" | "L";
const valid = (r: StandingRow): r is StandingRow & { position: number; played: number; points: number } =>
  r.position != null && r.played != null && r.points != null;

/** Bang xep hang tu cac tran da ket thuc trong fixtures_cache (du phong khi bang da luu rong hoac cu). Chi giai quoc noi. */
export function standingsFromFixtures(fixtures: FixtureRow[]): StandingRow[] {
  const seen = new Set<string>();
  const t = new Map<string, { played: number; points: number; gf: number; ga: number }>();
  const bump = (id: string, gf: number, ga: number) => {
    const x = t.get(id) ?? { played: 0, points: 0, gf: 0, ga: 0 };
    x.played++; x.gf += gf; x.ga += ga; x.points += gf > ga ? 3 : gf === ga ? 1 : 0;
    t.set(id, x);
  };
  for (const f of fixtures) {
    if (f.status !== "FT" || f.home_club_id == null || f.away_club_id == null || f.goals_home == null || f.goals_away == null) continue;
    const k = `${f.home_club_id}|${f.away_club_id}`;      // moi cap nha-khach chi mot lan trong mua; loai ban trung giua cac nguon
    if (seen.has(k)) continue;
    seen.add(k);
    bump(f.home_club_id, f.goals_home, f.goals_away); bump(f.away_club_id, f.goals_away, f.goals_home);
  }
  const rows = [...t.entries()].map(([team_id, x]) => ({ team_id, played: x.played, points: x.points, goal_diff: x.gf - x.ga, gf: x.gf }));
  rows.sort((a, b) => b.points - a.points || b.goal_diff - a.goal_diff || b.gf - a.gf || a.team_id.localeCompare(b.team_id));
  return rows.map((r, i) => ({ team_id: r.team_id, position: i + 1, played: r.played, points: r.points, goal_diff: r.goal_diff, updated_at: null }));
}

/** Ket qua gan nhat (trong cua so tra cuu) cua tung doi, tu cac tran da ket thuc. */
export function latestResults(fixtures: FixtureRow[], now: Date): Map<string, { res: Res; date: string }> {
  const from = now.getTime() - RIVAL.lookbackHours * 3600000;
  const out = new Map<string, { res: Res; date: string; t: number }>();
  for (const f of fixtures) {
    const t = new Date(f.kickoff_utc).getTime();
    if (f.status !== "FT" || f.goals_home == null || f.goals_away == null || t < from || t > now.getTime()) continue;
    const sides: [string | null, Res][] = [
      [f.home_club_id, f.goals_home > f.goals_away ? "W" : f.goals_home === f.goals_away ? "D" : "L"],
      [f.away_club_id, f.goals_away > f.goals_home ? "W" : f.goals_home === f.goals_away ? "D" : "L"],
    ];
    for (const [id, res] of sides) if (id && (out.get(id)?.t ?? 0) < t) out.set(id, { res, date: f.kickoff_utc, t });
  }
  return new Map([...out].map(([k, v]) => [k, { res: v.res, date: v.date }]));
}

/** Ket qua cua vong nay (N) hoac vong truoc (N-1), khong tinh theo gio. `played` = cac doi da xong tran vong N. */
export function roundResults(fixtures: FixtureRow[], rounds: Map<string, number>, round: number, now: Date): { results: Map<string, { res: Res; date: string }>; played: Set<string> } {
  const best = new Map<string, { res: Res; date: string; md: number }>(), played = new Set<string>();
  for (const f of fixtures) {
    const md = rounds.get(`${f.home_club_id}|${f.away_club_id}`);
    if (md === undefined || (md !== round && md !== round - 1)) continue;
    if (f.status !== "FT" || f.goals_home == null || f.goals_away == null || new Date(f.kickoff_utc).getTime() > now.getTime()) continue;
    const sides: [string, Res][] = [
      [f.home_club_id!, f.goals_home > f.goals_away ? "W" : f.goals_home === f.goals_away ? "D" : "L"],
      [f.away_club_id!, f.goals_away > f.goals_home ? "W" : f.goals_home === f.goals_away ? "D" : "L"],
    ];
    for (const [id, res] of sides) {
      if (md === round) played.add(id);
      if ((best.get(id)?.md ?? 0) < md) best.set(id, { res, date: f.kickoff_utc, md });
    }
  }
  return { results: new Map([...best].map(([k, v]) => [k, { res: v.res, date: v.date }])), played };
}

export interface SideMotivation extends MotivationResult {
  team: string; position: number | null; played: number | null; points: number | null;
  line: number | null; gap: number | null; rivals: { team: string; res: Res; date: string }[];
}
export interface MotivationReport {
  status: "OK" | "THIEU_DU_LIEU" | "KHONG_AP_DUNG";
  source: "league_standings" | "cup_league_phase" | "fixtures_cache" | null;
  note: string;
  home: SideMotivation | null; away: SideMotivation | null;
}

/** Phan tich mot doi: thu cac moc muc tieu, chon moc cho he so cao nhat. Ham thuan. */
export function analyseTeam(rows: StandingRow[], teamId: string, opponentId: string, lines: RaceLines, results: Map<string, { res: Res; date: string }>, playedRound?: Set<string>): SideMotivation | null {
  const byPos = rows.filter(valid).sort((a, b) => a.position - b.position);
  const T = byPos.find((r) => r.team_id === teamId);
  if (!T) return null;
  const ptsAt = (pos: number) => byPos.find((r) => r.position === pos)?.points ?? null;
  const cands: { kind: "top" | "relegation"; line: number; gap: number }[] = [];
  for (const L of lines.top) {
    const ref = T.position <= L ? ptsAt(L + 1) : ptsAt(L);
    if (ref !== null) cands.push({ kind: "top", line: L, gap: Math.abs(T.points - ref) });
  }
  if (lines.safe !== null) {
    const ref = T.position > lines.safe ? ptsAt(lines.safe) : ptsAt(lines.safe + 1);
    if (ref !== null) cands.push({ kind: "relegation", line: lines.safe, gap: Math.abs(T.points - ref) });
  }
  const rivals = byPos.filter((r) => r.team_id !== teamId && r.team_id !== opponentId
    && Math.abs(r.position - T.position) <= RIVAL.positionWindow && Math.abs(r.points - T.points) <= RIVAL.pointWindow);
  const evidence = rivals.flatMap((r) => { const x = results.get(r.team_id); return x ? [{ team: r.team_id, res: x.res, date: x.date }] : []; });
  // Tinh theo vong: doi thu chua da nhieu tran hon = chua da vong nay, doi nay da som va con co hoi vuot len.
  const pending = rivals.some((r) => (playedRound ? !playedRound.has(r.team_id) : r.played <= T.played));

  let best: SideMotivation | null = null;
  for (const c of cands) {
    const early = pending && c.gap <= MOTIVATION.nearGap;   // chi khi sat muc tieu (<= 3 diem)
    const m = motivationDetail({
      racingForTop: c.kind === "top", topRivalLost: early || evidence.some((e) => e.res !== "W"),
      relegationBattle: c.kind === "relegation", bottomRivalWon: early || evidence.some((e) => e.res === "W"),
      pointsGapToTarget: c.gap, played: T.played, totalMatches: lines.total,
    });
    const proven = c.kind === "top" ? evidence.some((e) => e.res !== "W") : evidence.some((e) => e.res === "W");
    const reason = m.kind && !proven ? "da som trong vong, doi thu canh tranh chua da" : m.reason;
    const cur: SideMotivation = { ...m, reason, team: teamId, position: T.position, played: T.played, points: T.points, line: c.line, gap: c.gap, rivals: evidence };
    if (!best || cur.factor > best.factor || (cur.factor === best.factor && cur.weight > best.weight)) best = cur;
  }
  return best ?? { factor: 1, weight: 0, kind: null, reason: "khong co moc muc tieu", team: teamId, position: T.position, played: T.played, points: T.points, line: null, gap: null, rivals: [] };
}

export interface MotivationDeps {
  repo: Repo; now: Date; season: string; providerName: string;
  /** Lam moi ket qua trong ngay cho doi thu chua cap nhat (nen tu choi neu het han muc API; khong bat buoc). */
  refreshDay?: (league: string, dayUtc: string) => Promise<void>;
}

export const NO_MOTIVATION: MotivationReport = { status: "KHONG_AP_DUNG", source: null, note: "", home: null, away: null };

export async function computeMotivation(d: MotivationDeps, b: BaselineRow): Promise<MotivationReport> {
  const league = b.league_code;
  const ids = clubIdsFromMatchId(b.match_id, league);
  if (!ids) return { ...NO_MOTIVATION, status: "THIEU_DU_LIEU", note: "khong tach duoc id doi tu match_id" };
  const cfg = await d.repo.leagueConfig(league).catch(() => null);
  const lines = raceLines(league, cfg);
  if (lines.total === 0) return { ...NO_MOTIVATION, note: "giai khong co bang xep hang" };

  // Ket qua gan day cua giai (da lam moi neu co tran vua xong ma nguon chua ghi nhan).
  const from = new Date(d.now.getTime() - RIVAL.lookbackHours * 3600000).toISOString();
  const to = d.now.toISOString();
  let recent = await d.repo.providerFixtures(league, d.season, from, to, d.providerName);
  const stale = recent.filter((f) => f.status !== "FT" && f.status !== "CANC" && f.status !== "PST"
    && new Date(f.kickoff_utc).getTime() + RIVAL.finishAfterMin * 60000 <= d.now.getTime());
  if (stale.length && d.refreshDay) {
    const days = [...new Set(stale.map((f) => f.kickoff_utc.slice(0, 10)))];
    try { for (const day of days) await d.refreshDay(league, day); } catch { /* ket qua doi thu la phan bo sung: loi nguon khong duoc chan GD2 */ }
    recent = await d.repo.providerFixtures(league, d.season, from, to, d.providerName);
  }
  // Uu tien so vong dau; giai khong co (C2, C3, vong loai truc tiep) thi lui ve cua so 72 gio.
  let results = latestResults(recent, d.now), playedRound: Set<string> | undefined;
  const roundRows = (await d.repo.fixtureRounds?.(league, d.season).catch(() => [])) ?? [];
  const rounds = new Map(roundRows.map((r) => [`${r.home_club_id}|${r.away_club_id}`, r.matchday]));
  const round = rounds.get(`${ids.home}|${ids.away}`);
  if (round !== undefined) ({ results, played: playedRound } = roundResults(await d.repo.finishedFixtures(league, d.season), rounds, round, d.now));

  // Bang xep hang: uu tien bang da luu neu moi hon tran xong gan nhat; khong thi tinh lai tu fixtures_cache (chi giai quoc noi).
  const saved = (await d.repo.standingsFor(league, d.season).catch(() => [])).filter(valid);
  const lastFinishEnd = Math.max(0, ...recent.filter((f) => f.status === "FT").map((f) => new Date(f.kickoff_utc).getTime() + RIVAL.finishAfterMin * 60000));
  const savedAt = Math.max(0, ...saved.map((r) => (r.updated_at ? new Date(r.updated_at).getTime() : 0)));
  const savedFresh = saved.length > 0 && (lastFinishEnd === 0 || savedAt >= lastFinishEnd);
  let rows = saved, source: MotivationReport["source"] = lines.cup ? "cup_league_phase" : "league_standings", note = "";
  if (!savedFresh && !lines.cup) {
    const calc = standingsFromFixtures(await d.repo.finishedFixtures(league, d.season));
    // Chi dung bang tinh lai khi du ca giai; thieu doi thi con te hon bang da luu (du cu).
    if (calc.length >= Math.max(2, lines.teams)) { rows = calc; source = "fixtures_cache"; note = saved.length ? "bang da luu cu hon tran vua xong, tinh lai tu ket qua" : "bang da luu rong, tinh lai tu ket qua"; }
  }
  if (rows.length === 0) return { status: "THIEU_DU_LIEU", source: null, note: "chua co bang xep hang trong Supabase", home: null, away: null };
  if (!savedFresh && source !== "fixtures_cache") note = "bang xep hang co the cu hon cac tran vua xong";

  const home = analyseTeam(rows, ids.home, ids.away, lines, results, playedRound);
  const away = analyseTeam(rows, ids.away, ids.home, lines, results, playedRound);
  if (!home && !away) return { status: "THIEU_DU_LIEU", source, note: "doi chua co trong bang xep hang", home, away };
  return { status: "OK", source, note, home, away };
}

/** Nhan he so dong luc vao xG hai doi. */
export function applyMotivation(lam: { h: number; a: number }, m: MotivationReport | null | undefined): { h: number; a: number } {
  if (!m || m.status !== "OK") return { ...lam };
  return { h: lam.h * (m.home?.factor ?? 1), a: lam.a * (m.away?.factor ?? 1) };
}
