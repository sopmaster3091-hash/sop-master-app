// BXH 5 giai quoc noi tu cac tran da xong trong mua, xep theo luat rieng cua tung giai (2026-27).
// Cup chau Au khong tinh o day: luot cuoi da cung gio.
// Chua co du lieu: diem fair-play, tran play-off, tru diem ky luat. Hoa het moi tieu chi thi xep theo ma doi.
import { motivationFactor } from "../../engine/index.ts";
import type { FixtureRow } from "../repo.ts";

export interface StandingRow { league_code: string; season: string; team_id: string; position: number; played: number; points: number; goal_diff: number; updated_at: string }
export const STANDING_LEAGUES = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"];

interface Match { h: string; a: string; gh: number; ga: number }
/** Thanh tich cua mot doi trong mot tap tran. */
function record(team: string, ms: Match[]) {
  const r = { played: 0, points: 0, gf: 0, ga: 0, gd: 0, wins: 0, awayWins: 0, awayGoals: 0 };
  for (const m of ms) {
    if (m.h !== team && m.a !== team) continue;
    const away = m.a === team, gf = away ? m.ga : m.gh, ga = away ? m.gh : m.ga;
    r.played++; r.gf += gf; r.ga += ga; r.gd += gf - ga;
    r.points += gf > ga ? 3 : gf === ga ? 1 : 0;
    if (gf > ga) { r.wins++; if (away) r.awayWins++; }
    if (away) r.awayGoals += gf;
  }
  return r;
}
type Rec = ReturnType<typeof record>;
/** overall: so lieu ca mua. h2h: chi cac tran giua nhung doi dang bang nhau, chi dung khi da da du luot di va ve. */
type Rule = { overall: keyof Rec } | { h2h: (keyof Rec)[] };
const o = (k: keyof Rec): Rule => ({ overall: k });

export const RULES: Record<string, Rule[]> = {
  EPL: [o("gd"), o("gf"), { h2h: ["points", "awayGoals"] }],
  LALIGA: [{ h2h: ["points", "gd"] }, o("gd"), o("gf")],
  SERIE_A: [{ h2h: ["points", "gd"] }, o("gd"), o("gf")],
  BUNDESLIGA: [o("gd"), o("gf"), { h2h: ["points", "gd", "awayGoals"] }, o("awayGoals")],
  LIGUE_1: [o("gd"), { h2h: ["points", "gd"] }, o("gf"), o("wins"), o("awayWins")],
};

/** Chia nhom bang diem theo lan luot tung tieu chi. */
function rank(group: string[], rules: Rule[], all: Match[], total: Map<string, Rec>): string[] {
  if (group.length < 2) return group;
  if (!rules.length) return [...group].sort();
  const [rule, ...rest] = rules;
  let keyOf: (t: string) => number[];
  if ("overall" in rule) keyOf = (t) => [total.get(t)![rule.overall]];
  else {
    const among = all.filter((m) => group.includes(m.h) && group.includes(m.a));
    if (among.length < group.length * (group.length - 1)) return rank(group, rest, all, total);
    keyOf = (t) => { const r = record(t, among); return rule.h2h.map((k) => r[k]); };
  }
  const buckets = new Map<string, { key: number[]; teams: string[] }>();
  for (const t of group) {
    const key = keyOf(t), b = buckets.get(key.join()) ?? { key, teams: [] };
    b.teams.push(t); buckets.set(key.join(), b);
  }
  return [...buckets.values()].sort((x, y) => { const i = x.key.findIndex((v, n) => v !== y.key[n]); return i < 0 ? 0 : y.key[i] - x.key[i]; })
    .flatMap((b) => rank(b.teams, rest, all, total));
}

export function standingsOf(league: string, season: string, fixtures: FixtureRow[], now: Date): StandingRow[] {
  const seen = new Map<string, Match>();   // nhieu nguon co the ghi cung mot tran: trung khi cung cap doi va cung ngay
  for (const f of fixtures) {
    const h = f.home_club_id, a = f.away_club_id;
    if (h && a && f.goals_home != null && f.goals_away != null) seen.set(`${h}|${a}|${(f.kickoff_utc ?? "").slice(0, 10)}`, { h, a, gh: f.goals_home, ga: f.goals_away });
  }
  const all = [...seen.values()];
  const total = new Map([...new Set(all.flatMap((m) => [m.h, m.a]))].map((t) => [t, record(t, all)]));
  const points = [...new Set([...total.values()].map((r) => r.points))].sort((a, b) => b - a);
  return points.flatMap((p) => rank([...total.keys()].filter((t) => total.get(t)!.points === p), RULES[league] ?? [o("gd"), o("gf")], all, total))
    .map((team_id, i) => { const r = total.get(team_id)!; return { league_code: league, season, team_id, position: i + 1, played: r.played, points: r.points, goal_diff: r.gd, updated_at: now.toISOString() }; });
}


export interface Zones { size: number; cup: boolean; totalGames: number; c1: number; euro: number; directRel: number; playoffRel: number; topLine: number; cutLine: number }
const dom = (size: number, directRel: number, playoffRel: number, c1: number, euro: number): Zones => ({ size, cup: false, totalGames: 2 * (size - 1), c1, euro, directRel, playoffRel, topLine: 0, cutLine: 0 });
const cup = (games: number): Zones => ({ size: 36, cup: true, totalGames: games, c1: 0, euro: 0, directRel: 0, playoffRel: 0, topLine: 8, cutLine: 24 });
/** c1 / euro = so hang trong nuoc co suat C1 va suat C2+C3 (theo hang). Nguon: UEFA / bao chi (tra cuu 12/2026):
 *  - EPL: 5 suat C1 (4 + suat thanh tich chau Au EPS, Anh dang dan dau he so), C2 2 suat (hang 6-7); suat C3 den tu cup lien doan nen khong tinh theo hang.
 *  - LALIGA / SERIE_A / BUNDESLIGA: 4 suat C1 (LaLiga co the +1 neu thu hang 2 he so mua nay); euro = 3 (C2 x2 + C3 x1) la MAC DINH CHUA XAC MINH.
 *  - LIGUE_1: 3 suat C1 tu dong (hang 4 vao vong loai C1); hang 5-6 C2, hang 7 vao play-off C3 (theo ligue1.com) => euro = 3.
 *  EPS/suat cuoi mua 2026/27 se chot theo he so UEFA luc ket thuc mua: sua c1 o day neu thay doi. */
export const ZONES: Record<string, Zones> = {
  EPL: dom(20, 3, 0, 5, 2), LALIGA: dom(20, 3, 0, 4, 3), SERIE_A: dom(20, 3, 0, 4, 3), BUNDESLIGA: dom(18, 2, 1, 4, 3), LIGUE_1: dom(18, 2, 1, 3, 3),
  C1: cup(8), C2: cup(8), C3: cup(6),
};
export const MIN_SEASON_PROGRESS = 0.5;
export const ROUND_LOOKBACK_H = 120;   // tim ket qua cung vong trong 5 ngay qua
export const ROUND_LOOKAHEAD_H = 96;   // tran con lai cua vong: trong 4 ngay toi

export interface TableRow { teamId: string; played: number; points: number; gf: number; ga: number; gd: number; position: number }

export function computeTable(rows: FixtureRow[], maxGamesPerTeam?: number): TableRow[] {
  const t = new Map<string, TableRow>();
  const get = (id: string): TableRow => { let r = t.get(id); if (!r) { r = { teamId: id, played: 0, points: 0, gf: 0, ga: 0, gd: 0, position: 0 }; t.set(id, r); } return r; };
  const asc = rows.filter((r) => r.status === "FT" && r.home_club_id && r.away_club_id && r.goals_home != null && r.goals_away != null)
    .sort((a, b) => a.kickoff_utc.localeCompare(b.kickoff_utc));
  for (const r of asc) {
    const h = get(r.home_club_id!), a = get(r.away_club_id!);
    if (maxGamesPerTeam !== undefined && (h.played >= maxGamesPerTeam || a.played >= maxGamesPerTeam)) continue;
    const gh = r.goals_home as number, ga = r.goals_away as number;
    h.played++; a.played++; h.gf += gh; h.ga += ga; a.gf += ga; a.ga += gh;
    if (gh > ga) h.points += 3; else if (gh < ga) a.points += 3; else { h.points++; a.points++; }
  }
  const list = [...t.values()].filter((r) => r.played > 0);
  for (const r of list) r.gd = r.gf - r.ga;
  list.sort((x, y) => y.points - x.points || y.gd - x.gd || y.gf - x.gf || x.teamId.localeCompare(y.teamId));
  list.forEach((r, i) => { r.position = i + 1; });
  return list;
}

/** Nhieu nguon co the ghi cung mot tran: giu mot dong cho moi cap doi (nha|khach) trong cung ngay. Chi dung cho giai quoc noi. */
function dedupePairs(rows: FixtureRow[]): FixtureRow[] {
  const m = new Map<string, FixtureRow>();
  for (const r of rows) if (r.home_club_id && r.away_club_id) m.set(`${r.home_club_id}|${r.away_club_id}|${(r.kickoff_utc ?? "").slice(0, 10)}`, r);
  return [...m.values()];
}

/** Giai quoc noi: so lieu tu computeTable, thu tu hang theo luat rieng tung giai (standingsOf). Cup: computeTable. */
export function tableFor(league: string, finished: FixtureRow[], now: Date = new Date()): TableRow[] {
  const z = ZONES[league];
  if (z?.cup || !RULES[league]) return computeTable(finished, z?.cup ? z.totalGames : undefined);
  const rows = dedupePairs(finished);
  const order = new Map(standingsOf(league, "", rows, now).map((r) => [r.team_id, r.position]));
  return computeTable(rows).map((r) => ({ ...r, position: order.get(r.teamId) ?? r.position })).sort((x, y) => x.position - y.position);
}

/** Doi vo dich cup chau Au mua nay: entry = suat nam sau ("C1" cho vo dich C1/C2, "EURO" cho vo dich C3). */
export interface EuroWinner { teamId: string; entry: "C1" | "EURO" }

/** Bang xet sau khi bo doi vo dich cup chau Au da co suat cao hon hang trong nuoc (suat thap ben duoi don len). */
export function effectiveRanking(table: TableRow[], z: Zones, winners: EuroWinner[] = []): { rows: TableRow[]; removed: Set<string> } {
  if (z.cup || winners.length === 0) return { rows: table, removed: new Set() };
  const rank = (pos: number) => (pos <= z.c1 ? 1 : pos <= z.c1 + z.euro ? 2 : 3);
  const removed = new Set<string>();
  for (const w of winners) {
    const me = table.find((r) => r.teamId === w.teamId);
    if (me && rank(me.position) > (w.entry === "C1" ? 1 : 2)) removed.add(w.teamId);
  }
  const rows = table.filter((r) => !removed.has(r.teamId)).map((r, i) => ({ ...r, position: i + 1 }));
  return { rows, removed };
}

export interface ResultOfDay { homeId: string; awayId: string; gh: number; ga: number }

/** Ket qua da xong cua CUNG VONG voi tran sap da: di nguoc thoi gian, dung khi gap doi da da trong vong (hoac tran vong truoc cua hai doi do). */
export function roundResults(fin: FixtureRow[], homeId: string, awayId: string, nowMs: number): ResultOfDay[] {
  const seen = new Set([homeId, awayId]), out: ResultOfDay[] = [];
  const desc = [...fin].sort((a, b) => b.kickoff_utc.localeCompare(a.kickoff_utc));
  for (const f of desc) {
    const t = new Date(f.kickoff_utc).getTime();
    if (t > nowMs) continue;
    if (t < nowMs - ROUND_LOOKBACK_H * 3600_000) break;
    if (!f.home_club_id || !f.away_club_id) continue;
    if (seen.has(f.home_club_id) || seen.has(f.away_club_id)) break;
    seen.add(f.home_club_id); seen.add(f.away_club_id);
    if (f.goals_home != null && f.goals_away != null) out.push({ homeId: f.home_club_id, awayId: f.away_club_id, gh: f.goals_home, ga: f.goals_away });
  }
  return out;
}

/** He so dong luc (Cong thuc 6) cua mot doi, tinh tren bang SAU ket qua vua co. */
export function motivationOf(table: TableRow[], teamId: string, z: Zones, results: ResultOfDay[], winners: EuroWinner[] = []): { factor: number; reason: Record<string, unknown> } {
  const none = (note: string) => ({ factor: 1, reason: { note } });
  if (!table.some((r) => r.teamId === teamId)) return none("doi chua co trong bang (dau mua / chua da tran nao)");
  const { rows, removed } = effectiveRanking(table, z, winners);
  if (removed.has(teamId)) return none("da chac suat chau Au mua sau (vo dich cup chau Au)");
  const me = rows.find((r) => r.teamId === teamId)!;
  if (me.played < z.totalGames * (z.cup ? 0 : MIN_SEASON_PROGRESS)) return none("dau mua, chua tinh he so");
  if (z.cup && me.played >= z.totalGames) return none("league phase da xong, vong sau khong ap dung");
  const remOf = (r: TableRow) => Math.max(0, z.totalGames - r.played);
  const ptsAt = (pos: number): number | null => rows.find((r) => r.position === pos)?.points ?? null;
  // Doi con "dua" voi mot moc neu ve mat toan hoc con co the vuot qua / bi tut xuong duoi moc do:
  //  - dang duoi moc: diem + 3 x so tran con lai >= diem moc (con voi toi);
  //  - dang tren hoac bang moc: doi dung o moc thang het tran con lai van bat kip duoc (diem - diem moc <= 3 x tran con lai cua doi do).
  const canRace = (r: TableRow, line: number, linePos: number): boolean => {
    const lineTeam = rows.find((x) => x.position === linePos);
    return r.points < line ? r.points + 3 * remOf(r) >= line : r.points - line <= 3 * (lineTeam ? remOf(lineTeam) : 0);
  };
  const contenders = (line: number, linePos: number) => rows.filter((r) => r.teamId !== teamId && canRace(r, line, linePos)).map((r) => r.teamId);
  const lost = new Set<string>(), won = new Set<string>();
  for (const r of results) {
    if (r.gh > r.ga) { won.add(r.homeId); lost.add(r.awayId); } else if (r.gh < r.ga) { won.add(r.awayId); lost.add(r.homeId); }
  }
  const mine = (line: number | null, linePos: number) => line !== null && canRace(me, line, linePos) ? Math.abs(me.points - line) : null;
  const lines = z.cup ? [{ name: "top8 (vao thang vong 16 doi)", pos: z.topLine, p: ptsAt(z.topLine) }, { name: "top24 (giu suat play-off)", pos: z.cutLine, p: ptsAt(z.cutLine) }]
    : [{ name: "vo dich", pos: 1, p: ptsAt(1) }, { name: "C1", pos: z.c1, p: ptsAt(z.c1) }, { name: "C2/C3", pos: z.c1 + z.euro, p: ptsAt(z.c1 + z.euro) }];
  let topGap: number | null = null, topLine = "", topRivalLost = false;
  for (const l of lines) {
    const g = mine(l.p, l.pos);
    if (g === null || g > 3) continue;
    const lostRival = contenders(l.p as number, l.pos).some((id) => lost.has(id));
    if (topGap === null || (lostRival && !topRivalLost)) { topGap = g; topLine = l.name; topRivalLost = lostRival; }
    if (lostRival) break;
  }
  let relGap: number | null = null, bottomRivalWon = false;
  if (!z.cup && z.directRel > 0) {
    const safePos = z.size - z.directRel - z.playoffRel, safe = ptsAt(safePos), g = mine(safe, safePos);
    if (g !== null && g <= 3) { relGap = g; bottomRivalWon = contenders(safe as number, safePos).some((id) => won.has(id)); }
  }
  const factor = motivationFactor({ racingForTop: topGap !== null, topRivalLost, relegationBattle: relGap !== null, bottomRivalWon, pointsGapToTarget: Math.min(topGap ?? Infinity, relGap ?? Infinity) });
  return { factor, reason: { position: me.position, points: me.points, played: me.played, topLine: topLine || null, topGap, topRivalLost, relegationGap: relGap, bottomRivalWon } };
}
