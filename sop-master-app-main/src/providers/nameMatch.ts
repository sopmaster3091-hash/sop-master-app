// Ghep ten doi giua cac nguon khac nhau (khong co bang CLB o day nen so khop theo token).
import { normalizeName } from "../clubMatch.ts";

const SYN: Record<string, string> = { praha: "prague", munchen: "munich", koln: "cologne", internazionale: "inter", wien: "vienna", st: "sint", truidense: "truiden", mjaellby: "mjallby" };
const syn = (xs: string[]) => xs.map((t) => SYN[t] ?? t);
const tokMatch = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
/** Gladbach moi nguon viet mot kieu (Borussia Monchengladbach / Borussia M'gladbach / B. Monchengladbach / Gladbach): so token khong ghep duoc, nen nhan theo chuoi chu cai lien nhau. */
const isGladbach = (s: string): boolean => s.toLowerCase().replace(/ö/g, "o").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "").includes("gladbach");
/** Moi token cua ten ngan hon phai khop mot token cua ten dai hon (Man City ~ Manchester City, Mainz ~ 1. FSV Mainz 05). */
export function sameClub(a: string, b: string): boolean {
  if (isGladbach(a) && isGladbach(b)) return true;
  const x = syn(normalizeName(a)), y = syn(normalizeName(b));
  if (!x.length || !y.length) return false;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.every((t) => l.some((u) => tokMatch(t, u)));
}
/** Hai tran la mot khi ca hai doi khop va gio da lech toi da `hours` gio. */
export function sameFixture(a: { homeName: string; awayName: string; kickoffUtc: string }, b: { homeName: string; awayName: string; kickoffUtc: string }, hours = 3): boolean {
  return Math.abs(new Date(a.kickoffUtc).getTime() - new Date(b.kickoffUtc).getTime()) <= hours * 3600000 && sameClub(a.homeName, b.homeName) && sameClub(a.awayName, b.awayName);
}
