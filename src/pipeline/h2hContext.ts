// Noi lich su H2H (h2h_history cua dong baseline) vao Cong thuc 3. Moi tran lich su ghi ro doi nha / doi khach, nen dao san van dung goc nhin.
import { h2hMatrix3D } from "../../engine/index.ts";
import type { CareerRecord, H2HMatrix, H2HView } from "../../engine/index.ts";
import type { H2HItem } from "../providers/types.ts";

/** "2-1" -> [2, 1]; khong doc duoc thi null (khong doan). */
export function parseScore(s: unknown): [number, number] | null {
  const m = /^\s*(\d+)\s*[-:]\s*(\d+)\s*$/.exec(String(s ?? ""));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Doi tran lich su sang goc nhin cua doi nha tran sap toi. Tran nao khong nhan ra ma CLB, hoac khong co ti so, thi bo qua. Moi nhat truoc. */
export function h2hViews(items: H2HItem[], homeId: string, awayId: string, resolve: (name: string) => string | null): H2HView[] {
  const out: H2HView[] = [];
  for (const it of items) {
    const sc = parseScore(it.score), h = resolve(it.home), a = resolve(it.away);
    if (!sc || !h || !a) continue;
    if (h === homeId && a === awayId) out.push({ date: it.date, homeGoals: sc[0], awayGoals: sc[1] });
    else if (h === awayId && a === homeId) out.push({ date: it.date, homeGoals: sc[1], awayGoals: sc[0] });
  }
  return out.sort((x, y) => y.date.localeCompare(x.date));
}

/** Ngay ca hai HLV hien tai cung nham chuc (ngay muon hon trong hai ngay); null neu thieu mot trong hai. */
export function tenureStart(homeSince?: string | null, awaySince?: string | null): string | null {
  const a = String(homeSince ?? "").slice(0, 10), b = String(awaySince ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(a) && /^\d{4}-\d{2}-\d{2}$/.test(b) ? (a > b ? a : b) : null;
}

export interface CareerRow { coach_a_key: string; coach_b_key: string; a_wins: number; draws: number; b_wins: number }
export const coachKey = (name: string): string => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Thanh tich su nghiep cua cap HLV, xoay theo goc nhin HLV doi nha. */
export function careerOf(rows: CareerRow[], homeCoach?: string | null, awayCoach?: string | null): CareerRecord | null {
  if (!homeCoach || !awayCoach) return null;
  const h = coachKey(homeCoach), a = coachKey(awayCoach);
  for (const r of rows) {
    if (r.coach_a_key === h && r.coach_b_key === a) return { homeWins: r.a_wins, draws: r.draws, awayWins: r.b_wins };
    if (r.coach_a_key === a && r.coach_b_key === h) return { homeWins: r.b_wins, draws: r.draws, awayWins: r.a_wins };
  }
  return null;
}

export function h2hContextFor(items: H2HItem[] | null | undefined, homeId: string, awayId: string, resolve: (name: string) => string | null, homeSince?: string | null, awaySince?: string | null, career: CareerRecord | null = null): H2HMatrix | null {
  if (!items?.length && !career) return null;
  return h2hMatrix3D(h2hViews(items ?? [], homeId, awayId, resolve), tenureStart(homeSince, awaySince), career);
}
