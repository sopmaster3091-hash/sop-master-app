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
  const all = [...found.values()];
  // Dong HLV: ghi ca hai.
  return all.length === 1 ? all[0] : all.length === 2 ? { name: all.map((c) => c.name).join(" / "), country: all[0].country } : null;
}
/** Cung nguoi: moi phan cua ten ngan nam trong ten dai (Benat San Jose ~ Benat San Jose Gil). */
export function samePerson(a: string, b: string): boolean {
  // "A / B" (dong HLV): trung mot trong hai la khong doi.
  if (a.includes(" / ") || b.includes(" / ")) return a.split(" / ").some((x) => b.split(" / ").some((y) => samePerson(x, y)));
  const [s, l] = [coachKey(a).split("-"), coachKey(b).split("-")].sort((x, y) => x.length - y.length);
  if (s.every((t) => l.includes(t))) return true;
  // Viet khac cua cung mot nguoi: cung chu cai dau cua ten, ho giong nhau (lech toi da 1 ky tu). Hansi/Hans-Dieter Flick, Adi/Adolf Hutter.
  return s[0][0] === l[0][0] && near(s.at(-1)!, l.at(-1)!);
}
const near = (a: string, b: string): boolean => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
};
export function teamsFromLeague(props: any): { id: number; name: string }[] {
  const out = new Map<number, string>();
  for (const m of props?.fixtures?.allMatches ?? props?.matches?.allMatches ?? [])
    for (const t of [m?.home, m?.away]) if (t?.id && (t.longName || t.name)) out.set(Number(t.id), t.longName || t.name);
  return [...out].map(([id, name]) => ({ id, name }));
}
/** Doi FotMob khop DUY NHAT voi ten CLB (uu tien trung ten y nguyen). */
export function teamOf(teams: { id: number; name: string }[], club: string) {
  // "Lille" khong phai "Lillestroem": tu dai tu 5 chu ma chi trung phan dau thi khong nhan.
  const tokens = (x: string) => coachKey(x).split("-");
  const cut = (a: string, b: string) => tokens(a).some((s) => tokens(b).some((l) => s.length >= 5 && l !== s && l.startsWith(s) && !tokens(a).includes(l)));
  const exact = teams.filter((t) => coachKey(t.name) === coachKey(club));
  const hits = exact.length ? exact : teams.filter((t) => sameClub(t.name, club) && !cut(t.name, club) && !cut(club, t.name));
  return hits.length === 1 ? hits[0] : null;
}
