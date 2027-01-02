// Phân tích đội hình từ nhật ký phút thi đấu (player_minutes_log): vai trò theo sơ đồ, trụ cột vắng (E-03), RQI (E-09), LFI (E-07).
// Nhật ký chỉ có từ lúc GĐ4b bắt đầu chạy nên NHỮNG TRẬN ĐẦU TIÊN các giá trị này là null (thiếu dữ liệu), không điền thay (D1).
import { EUROPE_TRIP_DAYS, fatigueUnits, K_COMP, overloadFactor, lfi as lfiEngine, rqiPct } from "../../engine/index.ts";
import type { AbsentPosition, CompetitionKind, Missing, MinuteEntry } from "../../engine/index.ts";
import type { MinuteRow, UnavailableRow } from "../repo.ts";
import { nameKey } from "./extraMinutes.ts";
import type { PlayerLine } from "../providers/types.ts";

export type RoleCode = "GK" | "CB" | "FB" | "CM" | "W" | "ST" | "OTHER";
export interface LineupPlayer { id: string; name: string; pos: string | null; grid: string | null; number?: number | null; role: RoleCode }
export const pkey = (providerId: string): string => `af:${providerId}`;

/** Vai trò từ vị trí + ô lưới (hàng:cột) của API-Football. Đây là suy đoán theo sơ đồ: cột biên của hàng hậu vệ = bên cánh, v.v. */
export function withRoles(players: PlayerLine[]): LineupPlayer[] {
  const rows = new Map<number, number>();
  const parse = (g: string | null) => { const m = /^(\d+):(\d+)$/.exec(g ?? ""); return m ? { r: Number(m[1]), c: Number(m[2]) } : null; };
  for (const p of players) { const g = parse(p.grid); if (g) rows.set(g.r, (rows.get(g.r) ?? 0) + 1); }
  return players.map((p) => {
    const g = parse(p.grid), size = g ? rows.get(g.r) ?? 0 : 0;
    const edge = g ? g.c === 1 || g.c === size : false;
    let role: RoleCode = "OTHER";
    if (p.pos === "G") role = "GK";
    else if (p.pos === "D") role = g ? (edge ? "FB" : "CB") : "CB";
    else if (p.pos === "M") role = g && size >= 4 && edge ? "W" : "CM";
    else if (p.pos === "F") role = g && size >= 3 && edge ? "W" : "ST";
    return { id: p.id, name: p.name, pos: p.pos, grid: p.grid, number: p.number ?? null, role };
  });
}

const family = (r: RoleCode | string | null): string => (r === "GK" ? "G" : r === "CB" || r === "FB" ? "D" : r === "CM" ? "M" : r === "W" || r === "ST" ? "A" : "M");
const toAbsent = (r: RoleCode | string | null): AbsentPosition => (r === "GK" || r === "CB" || r === "CM" || r === "W" || r === "ST" || r === "FB" ? r : "OTHER");

export interface SquadResult {
  usualKnown: boolean;
  coreAbsent: { gk: boolean; cb: boolean; cm: boolean; st: boolean } | null;
  absentNames: string[];
  rqi: number | null;
  absent: AbsentPosition[] | null;  // vị trí chủ lực không có tên trong đội hình đăng ký
  lfi: number | null;
  fatigue?: number | null;          // do ton suc trung binh doi da chinh, don vi tran/tuan
  travelled: number;                // so cau thu da chinh bi cong tai di chuyen cup chau Au
  keyFoulsAvg: number | null;       // số lỗi TB/trận cao nhất trong các hậu vệ + tiền vệ trung tâm đá chính hôm nay (công thức 4)
  defErrors: number | null;         // lỗi dẫn đến cú sút TB/trận, cộng các hậu vệ + tiền vệ trung tâm đá chính (công thức 4)
  notes: string[];
}

const DAY = 86400000;
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** match_ref = YYYYMMDD_C1_chuNha_khach: dung khi doi nay la khach o cup chau Au.
 *  Sieu cup Tay Ban Nha (ESPSC) da o nuoc ngoai (2027: Istanbul) nen CA HAI doi deu di chuyen. */
export const isEuropeAway = (r: MinuteRow, clubId: string): boolean =>
  /^\d{8}_ESPSC_/.test(r.match_ref) || r.competition_kind === "european_cup" && /^\d{8}_C[123]_[^_]+_([^_]+)$/.exec(r.match_ref)?.[1] === clubId;

/** Nghi tu 21 ngay va co ghi nhan chan thuong trong quang nghi: tran dau 0.92, tran hai 0.96, sau do 1. */
export function returnFactor(playerId: string, club: MinuteRow[], injuries: UnavailableRow[], kickoff: Date): number {
  const today = kickoff.toISOString().slice(0, 10);
  const apps = club.filter((r) => r.player_id === playerId && r.match_date < today).map((r) => r.match_date).sort();
  const hurt = injuries.filter((i) => i.player_id === playerId && i.type === "injury" && i.match_date < today).map((i) => i.match_date).sort();
  const gap = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / DAY;
  const last = apps.at(-1), prev = apps.at(-2);
  if (!hurt.length) return 1;
  if (gap(last ?? hurt[0], today) >= 21 && hurt.some((d) => !last || d > last)) return 0.92;
  if (last && prev && gap(prev, last) >= 21 && hurt.some((d) => d > prev && d < last)) return 0.96;
  return 1;
}

export function analyzeSquad(a: { clubId: string; starters: LineupPlayer[]; subs: PlayerLine[]; log: MinuteRow[]; kickoff: Date; injuries?: UnavailableRow[]; europeAwayToday?: boolean; extra?: MinuteRow[]; departed?: { club_id: string; player_name: string; effective_date: string }[] }): SquadResult {
  const res: SquadResult = { usualKnown: false, coreAbsent: null, absentNames: [], rqi: null, absent: null, lfi: null, travelled: 0, keyFoulsAvg: null, defErrors: null, notes: [] };
  const club = a.log.filter((r) => r.club_id === a.clubId);
  const matches = [...new Map(club.map((r) => [r.match_ref, r.match_date])).entries()].sort((x, y) => y[1].localeCompare(x[1]));
  const last5 = new Set(matches.slice(0, 5).map((m) => m[0]));
  // Do met: nhat ky chinh + phut doi U / doi tuyen / giao huu (bo dong trung ngay voi nhat ky chinh).
  const logged = new Set(club.map((r) => `${r.player_id}|${r.match_date}`));
  const load = [...club, ...(a.extra ?? []).filter((r) => r.club_id === a.clubId && !logged.has(`${r.player_id}|${r.match_date}`))];
  const gone = new Set((a.departed ?? []).filter((d) => d.club_id === a.clubId && d.effective_date <= a.kickoff.toISOString().slice(0, 10)).map((d) => nameKey(d.player_name)));
  const ratingOf = (pid: string): number | null => avg(club.filter((r) => r.player_id === pid && r.rating !== null && last5.has(r.match_ref)).map((r) => Number(r.rating)));

  // ---- Công thức 4: lỗi TB/trận của cầu thủ phòng ngự then chốt (cần >= 3 lần ra sân có số lỗi trong nhật ký) ----
  const foulAvgs = a.starters.filter((p) => p.role === "CB" || p.role === "FB" || p.role === "CM").flatMap((p) => {
    const rows = club.filter((r) => r.player_id === pkey(p.id) && r.fouls !== null && r.fouls !== undefined && r.minutes_played > 0);
    return rows.length >= 3 ? [rows.reduce((s, r) => s + Number(r.fouls), 0) / rows.length] : [];
  });
  res.keyFoulsAvg = foulAvgs.length ? Math.max(...foulAvgs) : null;
  if (res.keyFoulsAvg === null) res.notes.push("Loi ca nhan: nhat ky chua co so loi cua du 3 tran cho hau ve/tien ve trung tam");

  const errAvgs = a.starters.filter((p) => p.role === "CB" || p.role === "FB" || p.role === "CM").flatMap((p) => {
    const rows = club.filter((r) => r.player_id === pkey(p.id) && r.errors_leading_to_shot !== null && r.errors_leading_to_shot !== undefined && r.minutes_played > 0);
    return rows.length >= 3 ? [rows.reduce((s, r) => s + Number(r.errors_leading_to_shot), 0) / rows.length] : [];
  });
  res.defErrors = errAvgs.length ? errAvgs.reduce((s, x) => s + x, 0) : null;

  // ---- LFI: cần ít nhất 2 trận của đội đã ghi trong 14 ngày gần nhất ----
  const recent = club.filter((r) => (a.kickoff.getTime() - new Date(r.match_date).getTime()) / DAY < 14 && (a.kickoff.getTime() - new Date(r.match_date).getTime()) >= 0);
  const recentMatches = new Set(recent.map((r) => r.match_ref));
  if (recentMatches.size >= 2 && a.starters.length === 11) {
    const inputs = a.starters.map((p) => {
      const entries: MinuteEntry[] = load.filter((r) => { const d = (a.kickoff.getTime() - new Date(r.match_date).getTime()) / DAY; return r.player_id === pkey(p.id) && d >= 0 && d < 14; }).map((r) => ({
        minutes: r.minutes_played, kind: r.competition_kind as CompetitionKind, daysAgo: Math.floor((a.kickoff.getTime() - new Date(r.match_date).getTime()) / DAY),
      }));
      const minutes45d = load.filter((r) => { const d = (a.kickoff.getTime() - new Date(r.match_date).getTime()) / DAY; return r.player_id === pkey(p.id) && d >= 0 && d < 45; })
        .reduce((s, r) => s + r.minutes_played, 0);
      if (overloadFactor(minutes45d) > 1) res.notes.push(`Qua tai: ${p.name} ${minutes45d} phut/45 ngay`);
      // Di chuyen: hom nay da cup chau Au san khach, hoac vua da san khach cup chau Au trong EUROPE_TRIP_DAYS ngay.
      const tripped = a.europeAwayToday === true || recent.some((r) => r.player_id === pkey(p.id) && isEuropeAway(r, a.clubId)
        && Math.floor((a.kickoff.getTime() - new Date(r.match_date).getTime()) / DAY) <= EUROPE_TRIP_DAYS);
      if (tripped) res.travelled++;
      return { entries, travel: tripped ? "europe_away" as const : "none" as const, minutes45d };
    });
    res.lfi = lfiEngine(inputs);
    if (res.travelled) res.notes.push(`Di chuyen cup chau Au: ${res.travelled}/11 cau thu, cong tai`);
    res.notes.push("LFI gom nhat ky CLB + phut doi U/doi tuyen/giao huu da quet");
  } else res.notes.push("LFI: nhat ky phut chua du 2 tran trong 14 ngay");

  // ---- Chủ lực thường xuyên: đá chính từ 3 trong 5 trận gần nhất đã ghi ----
  if (matches.length < 3) { res.notes.push("Chu luc/RQI/truc doc: nhat ky chua du 3 tran"); return res; }
  const starts = new Map<string, { n: number; name: string; role: string | null }>();
  for (const r of club.filter((x) => last5.has(x.match_ref) && x.is_starter && !gone.has(nameKey(x.player_name)))) {
    const cur = starts.get(r.player_id) ?? { n: 0, name: r.player_name, role: r.role };
    cur.n++; if (r.role) cur.role = r.role; starts.set(r.player_id, cur);
  }
  const usual = [...starts.entries()].filter(([, v]) => v.n >= 3).sort((x, y) => y[1].n - x[1].n).slice(0, 11);
  if (usual.length < 9) { res.notes.push("Chu luc: it hon 9 nguoi da 'da chinh 3/5 tran'"); return res; }
  res.usualKnown = true;

  const squad = new Set([...a.starters, ...a.subs].map((p) => pkey(p.id)));
  const startXI = new Set(a.starters.map((p) => pkey(p.id)));
  const outOfSquad = usual.filter(([id]) => !squad.has(id));
  const notStarting = usual.filter(([id]) => !startXI.has(id));
  res.absentNames = outOfSquad.map(([, v]) => v.name);
  const has = (role: string) => outOfSquad.some(([, v]) => v.role === role);
  res.coreAbsent = { gk: has("GK"), cb: has("CB"), cm: has("CM"), st: has("ST") };
  res.absent = outOfSquad.map(([, v]) => toAbsent(v.role));

  // ---- RQI: người thay thế = cầu thủ đá chính hôm nay không thuộc nhóm chủ lực, ghép theo vai trò rồi theo nhóm vị trí ----
  const usualIds = new Set(usual.map(([id]) => id));
  const newcomers = a.starters.filter((p) => !usualIds.has(pkey(p.id)));
  const ratings = usual.map(([id]) => ratingOf(id));
  const known = ratings.filter((x): x is number => x !== null);
  if (known.length < usual.length - 2) { res.notes.push("RQI: thieu diem danh gia cua chu luc"); return res; }
  const fill = avg(known)!;
  const startersRatings = ratings.map((x) => x ?? fill);
  const missing: Missing[] = [];
  const pool = [...newcomers];
  for (const [id, v] of [...notStarting].sort((x, y) => (ratingOf(y[0]) ?? fill) - (ratingOf(x[0]) ?? fill))) {
    const idx = pool.findIndex((p) => p.role === v.role) >= 0 ? pool.findIndex((p) => p.role === v.role) : pool.findIndex((p) => family(p.role) === family(v.role));
    const rep = idx >= 0 ? pool.splice(idx, 1)[0] : pool.shift();
    const backup = rep ? ratingOf(pkey(rep.id)) : null;
    if (!rep || backup === null) { res.notes.push("RQI: thieu diem danh gia cua nguoi thay the"); return res; }
    missing.push({ starterRating: ratingOf(id) ?? fill, backupRating: backup, fit: rep.role === v.role ? "natural" : family(rep.role) === family(v.role) ? "alt_position" : "out_of_position" });
  }
  res.rqi = rqiPct(startersRatings, missing);
  const units = a.starters.map((p) => {
    let k7 = 0, k14 = 0;
    for (const r of load) {
      const d = (a.kickoff.getTime() - new Date(r.match_date).getTime()) / DAY;
      if (r.player_id !== pkey(p.id) || d < 0 || d >= 14) continue;
      const m = r.minutes_played * (K_COMP[r.competition_kind as keyof typeof K_COMP] ?? 0.85);
      k14 += m; if (d < 7) k7 += m;
    }
    return fatigueUnits(k7, k14);
  });
  res.fatigue = club.length ? avg(units) : null;
  // Nguoi moi tro lai tu chan thuong: diem thap hon (tran dau x0.92, tran hai x0.96).
  const total = startersRatings.reduce((s, x) => s + x, 0);
  for (const p of a.starters) {
    const f = returnFactor(pkey(p.id), club, a.injuries ?? [], a.kickoff);
    if (f === 1) continue;
    const all = club.filter((r) => r.player_id === pkey(p.id) && r.rating !== null).map((r) => Number(r.rating));
    res.rqi -= ((avg(all) ?? fill) * (1 - f) / total) * 100;
    res.notes.push(`Moi tro lai tu chan thuong: ${p.name} x${f}`);
  }
  return res;
}
