// Tu dong lap danh sach tran can lay xG (data/xg-matches.json): cac tran DA DA trong mua cua 8 giai tren FotMob, moi doi lay toi da N tran gan nhat.
// Ten doi duoc doi ve ten CLB chuan trong DB (qua ClubMatcher) de ghep duoc o GD1; doi khong ghep duoc bi bo va bao lai.
import type { XgMatchRef } from "./xgIngest.ts";

/** Ma giai FotMob. CHUA kiem chung tren may that (47/87/55/54/53 la 5 giai VDQG, 42/73/10216 la C1/C2/C3): chay tac vu nap-xg va xem log. */
export const FOTMOB_LEAGUES: Record<string, string> = { EPL: "47", LALIGA: "87", SERIE_A: "55", BUNDESLIGA: "54", LIGUE_1: "53", C1: "42", C2: "73", C3: "10216" };

/** Cup quoc noi. nation = giai noi dia dung de thu hep ghep ten; name = kiem lai ten giai tren trang, sai ma thi BO QUA (khong nap nham giai). */
export const FOTMOB_CUPS: Record<string, { id: string; nation: string; name: RegExp }> = {
  FA_CUP: { id: "132", nation: "EPL", name: /fa cup/i },
  EFL_CUP: { id: "133", nation: "EPL", name: /efl cup|league cup|carabao/i },
  COPA_DEL_REY: { id: "138", nation: "LALIGA", name: /copa del rey/i },
  COPPA_ITALIA: { id: "141", nation: "SERIE_A", name: /coppa italia/i },
  DFB_POKAL: { id: "209", nation: "BUNDESLIGA", name: /dfb[ -]?pokal/i },
  COUPE_DE_FRANCE: { id: "134", nation: "LIGUE_1", name: /coupe de france/i },
};

/** Ten giai tren trang FotMob (details.name / details.shortName). */
export function fotmobLeagueName(json: unknown): string {
  const d = (json as { details?: { name?: string; shortName?: string } } | null)?.details;
  return `${d?.name ?? ""} ${d?.shortName ?? ""}`.trim();
}

export interface FotmobMatch { id: string; home: string; away: string; date: string; pageUrl?: string }

/** JSON giai cua FotMob -> cac tran da xong (khong huy). Chap nhan fixtures.allMatches hoac matches.allMatches; tran thieu truong bi bo. */
export function parseFotmobLeague(json: unknown): FotmobMatch[] {
  const j = json as { fixtures?: { allMatches?: unknown[] }; matches?: { allMatches?: unknown[] } } | null;
  const list = j?.fixtures?.allMatches ?? j?.matches?.allMatches ?? [];
  const out: FotmobMatch[] = [];
  for (const x of list) {
    const m = x as { id?: number | string; pageUrl?: string; home?: { name?: string; longName?: string }; away?: { name?: string; longName?: string }; status?: { finished?: boolean; cancelled?: boolean; utcTime?: string } };
    const home = m.home?.longName || m.home?.name, away = m.away?.longName || m.away?.name, t = m.status?.utcTime;
    if (m.id === undefined || !home || !away || !t || !m.status?.finished || m.status.cancelled) continue;
    const date = new Date(t).toISOString().slice(0, 10);
    if (Number.isNaN(Date.parse(t))) continue;
    out.push({ id: String(m.id), home, away, date, ...(typeof m.pageUrl === "string" && m.pageUrl.startsWith("/matches/") ? { pageUrl: m.pageUrl } : {}) });
  }
  return out;
}

export interface SelectReport { matches: XgMatchRef[]; unmatched: Record<string, number> }

/** resolve: ten FotMob -> ten CLB chuan (hoac null). Moi doi toi da perTeam tran gan nhat (>= since); mot tran duoc giu neu it nhat mot doi con thieu.
 *  Chi can MOT doi thuoc 166 CLB: doi kia giu ten FotMob, danh dau outside de chi ghi dong cua CLB minh. */
export function selectXgMatches(all: { league: string; m: FotmobMatch }[], resolve: (name: string, league: string) => string | null, since: string, perTeam = 12): SelectReport {
  const unmatched: Record<string, number> = {};
  const cand: XgMatchRef[] = [];
  const seen = new Set<string>();
  for (const { league, m } of all.slice().sort((a, b) => b.m.date.localeCompare(a.m.date))) {
    if (m.date < since || seen.has(m.id)) continue;
    const h = resolve(m.home, league), a = resolve(m.away, league);
    if (!h) unmatched[m.home] = (unmatched[m.home] ?? 0) + 1;
    if (!a) unmatched[m.away] = (unmatched[m.away] ?? 0) + 1;
    if ((!h && !a) || h === a) continue;
    seen.add(m.id);
    cand.push({ matchId: m.id, date: m.date, home: h ?? m.home, away: a ?? m.away, league, ...(!h ? { outside: "home" as const } : !a ? { outside: "away" as const } : {}), ...(m.pageUrl ? { pageUrl: m.pageUrl } : {}) });
  }
  const cnt = new Map<string, number>();
  const kept: XgMatchRef[] = [];
  for (const c of cand) {   // cand da sap moi nhat truoc
    const ch = cnt.get(c.home) ?? 0, ca = cnt.get(c.away) ?? 0;
    // Doi ngoai 166 CLB khong tinh vao han muc.
    if ((c.outside === "home" || ch >= perTeam) && (c.outside === "away" || ca >= perTeam)) continue;
    cnt.set(c.home, ch + 1); cnt.set(c.away, ca + 1);
    kept.push(c);
  }
  return { matches: kept.reverse(), unmatched };
}
