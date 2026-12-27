// Kiem tra HLV hang tuan: doc trang doi FotMob, so voi clubs.head_coach. Cau truc trang CHUA kiem chung tren du lieu that.
import { sameClub } from "../providers/nameMatch.ts";
import { coachKey } from "./h2hContext.ts";

export interface Coach { name: string; country: string | null }
/** Tim nhom "coach" trong pageProps trang doi. Khong co dung mot HLV thi null (khong doan). */
export function coachFromProps(props: unknown): Coach | null {
  const found = new Map<string, Coach>();
  const walk = (x: any): void => {
    if (!x || typeof x !== "object") return;
    if (String(x.title).toLowerCase() === "coach" && Array.isArray(x.members))
      for (const m of x.members) if (typeof m?.name === "string" && m.name.trim()) found.set(coachKey(m.name), { name: m.name.trim(), country: m.cname ?? null });
    Object.values(x).forEach(walk);
  };
  walk(props);
  return found.size === 1 ? [...found.values()][0] : null;
}
/** Cung nguoi: moi phan cua ten ngan nam trong ten dai (Benat San Jose ~ Benat San Jose Gil). */
export function samePerson(a: string, b: string): boolean {
  const [s, l] = [coachKey(a).split("-"), coachKey(b).split("-")].sort((x, y) => x.length - y.length);
  return s.every((t) => l.includes(t));
}
export function teamsFromLeague(props: any): { id: number; name: string }[] {
  const out = new Map<number, string>();
  for (const m of props?.fixtures?.allMatches ?? props?.matches?.allMatches ?? [])
    for (const t of [m?.home, m?.away]) if (t?.id && (t.longName || t.name)) out.set(Number(t.id), t.longName || t.name);
  return [...out].map(([id, name]) => ({ id, name }));
}
/** Doi FotMob khop DUY NHAT voi ten CLB (uu tien trung ten y nguyen). */
export function teamOf(teams: { id: number; name: string }[], club: string) {
  const exact = teams.filter((t) => coachKey(t.name) === coachKey(club));
  const hits = exact.length ? exact : teams.filter((t) => sameClub(t.name, club));
  return hits.length === 1 ? hits[0] : null;
}
