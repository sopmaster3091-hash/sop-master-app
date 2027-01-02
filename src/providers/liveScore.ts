// LiveScore (prod-cdn-public-api.livescore.com): lich tran theo ngay + doi hinh. Them lich su doi dau (H2H) bo sung cho SportAPI. KHONG co keo.
// Cau truc JSON viet theo log thuc te cua probe (khoa Stages/Events/Eid/Esd/Eps/T1/T2, Lu/Ps/Fp/Fo) nhung CHUA chay voi doi hinh truoc tran that.
// Nguyen tac: doc khong chac chan thi tra null (GD3 se cho luot sau), khong doan.
import type { FixtureDetail, FixtureStatus, H2HItem, LeagueCode, LineupSide, NormFixture, PlayerLine, QuotaState } from "./types.ts";
import { ProviderError } from "./types.ts";
import { canonPlayerId } from "./playerKey.ts";
import type { FormMatch, TeamForm } from "../pipeline/form.ts";
import { sameClub, sameFixture } from "./nameMatch.ts";
import { parseRefereeFromHtml } from "./refereePage.ts";

export const LS_BASE = "https://prod-cdn-public-api.livescore.com/v1/api/app";
/** Tham so mui gio trong URL lich ngay. Esd trong danh sach ngay tinh theo mui gio nay
 *  (kiem chung tu log: Esd 20261213003000 trong danh sach = 17:30 UTC theo /info). */
export const LS_TZ_HOURS = 7;

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const DOMESTIC: [LeagueCode, string, string[]][] = [
  ["EPL", "england", ["premier league"]],
  ["LALIGA", "spain", ["laliga", "la liga", "laliga ea sports", "laliga santander", "primera division"]],
  ["SERIE_A", "italy", ["serie a", "serie a enilive", "serie a tim"]],
  ["BUNDESLIGA", "germany", ["bundesliga"]],
  ["LIGUE_1", "france", ["ligue 1", "ligue 1 mcdonald s", "ligue 1 uber eats"]],
];
const NOT_MEN_FIRST_TEAM = /women|qualif|youth|u19|u21|u23|reserve/;
const NOT_UEFA = /\b(afc|caf|concacaf|ofc|asian|africa|oceania)\b/;

/** Giai quoc noi: Snm = ten giai, Cnm = nuoc. Cup chau Au: LiveScore de ten giai o Cnm / CompN, con Snm chi la vong ("League Stage"). */
export function leagueOfStage(snm: string, cnm: string, compn = ""): LeagueCode | null {
  const s = key(snm), c = key(cnm);
  for (const [code, country, names] of DOMESTIC) if (c === country && names.includes(s)) return code;
  const all = `${key(compn)} ${c} ${s}`;
  if (NOT_MEN_FIRST_TEAM.test(all) || NOT_UEFA.test(all)) return null;
  if (all.includes("conference league")) return "C3";
  if (all.includes("europa league")) return "C2";
  if (all.includes("champions league")) return "C1";
  return null;
}

/** Eps -> trang thai chuan hoa. */
export function statusOf(eps: unknown): FixtureStatus {
  const s = String(eps ?? "").trim().toUpperCase();
  if (s === "FT" || s === "AET" || s === "AP" || s === "AWD") return "FT";
  if (s === "NS" || s === "") return "NS";
  if (s.startsWith("POSTP") || s === "PST") return "PST";
  if (s.startsWith("CANC") || s.startsWith("ABD") || s.startsWith("ABN")) return "CANC";
  if (s === "HT" || /\d/.test(s) || s === "LIVE") return "LIVE";
  return "NS";
}

/** "20261213003000" (gio dia phuong, tz gio) -> ISO UTC. */
export function esdToUtcIso(esd: unknown, tzHours: number = LS_TZ_HOURS): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(esd ?? ""));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - tzHours * 3600000;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

interface RawTeam { Nm?: string; ID?: string | number }
interface RawEvent { Eid?: string | number; Eps?: string; Esd?: string | number; T1?: RawTeam[]; T2?: RawTeam[]; Tr1OR?: string | number; Tr2OR?: string | number; Trp1?: string | number; Trp2?: string | number; Tr1?: string | number; Tr2?: string | number }
interface RawStage { Snm?: string; Cnm?: string; CompN?: string; Events?: RawEvent[] }

const goal = (v: unknown): number | null => { if (v === undefined || v === null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

export function normalizeDay(json: unknown, season: string): NormFixture[] {
  const stages = ((json as { Stages?: RawStage[] } | null)?.Stages ?? []) as RawStage[];
  const out: NormFixture[] = [];
  for (const st of stages) {
    const league = leagueOfStage(String(st.Snm ?? ""), String(st.Cnm ?? ""), String(st.CompN ?? ""));
    if (!league) continue;
    for (const ev of st.Events ?? []) {
      const iso = esdToUtcIso(ev.Esd), home = ev.T1?.[0]?.Nm, away = ev.T2?.[0]?.Nm;
      if (ev.Eid === undefined || !iso || !home || !away) continue;
      const status = statusOf(ev.Eps);
      // Hiep phu/luan luu: ti so tat toan = ti so 90 phut (Tr1OR/Tr2OR), khong co thi de trong; ti so cuoi (Tr1/Tr2) giu trong extra de biet doi di tiep.
      const eps = String(ev.Eps ?? "").trim().toUpperCase(), ext = eps === "AET" ? "AET" : eps === "AP" ? "PEN" : null;
      const t1 = ext ? ev.Tr1OR : ev.Tr1, t2 = ext ? ev.Tr2OR : ev.Tr2;
      out.push({ provider: "livescore", providerFixtureId: String(ev.Eid), leagueCode: league, season, kickoffUtc: iso, status,
        homeName: home, awayName: away,
        ...(ev.T1?.[0]?.ID !== undefined ? { homeTeamId: String(ev.T1[0].ID) } : {}), ...(ev.T2?.[0]?.ID !== undefined ? { awayTeamId: String(ev.T2[0].ID) } : {}),
        goalsHome: status === "FT" || status === "LIVE" ? goal(t1) : null, goalsAway: status === "FT" || status === "LIVE" ? goal(t2) : null,
        // Trp1/Trp2 = ti so luan luu (CHUA kiem chung tren du lieu that; khong co thi de trong).
        ...(ext ? { extra: { kind: ext, finalHome: goal(ev.Tr1), finalAway: goal(ev.Tr2), ...(ext === "PEN" && goal(ev.Trp1) !== null && goal(ev.Trp2) !== null ? { penHome: goal(ev.Trp1), penAway: goal(ev.Trp2) } : {}) } } : {}) });
    }
  }
  return out;
}

// ---- doi hinh ----
interface RawPlayer { Pid?: string | number; Aid?: string | number; Fn?: string; Ln?: string; Pnt?: string; Pos?: number | string; Pon?: string; Fp?: string; Snu?: number | string }
interface RawLineupTeam { Tnb?: number | string; Fo?: string; Ps?: RawPlayer[] }

const posOf = (p: RawPlayer): string | null => {
  const n = Number(p.Pos);
  if (n === 1) return "G"; if (n === 2) return "D"; if (n === 3) return "M"; if (n === 4) return "F";
  const t = String(p.Pon ?? "").toLowerCase();
  if (t.startsWith("goal")) return "G"; if (t.startsWith("def")) return "D"; if (t.startsWith("mid")) return "M";
  if (t.startsWith("for") || t.startsWith("att") || t.startsWith("str")) return "F";
  return null;
};
/** Cau thu da chinh = co vi tri so do "hang:cot" voi hang >= 1. Khong dung thu tu danh sach de doan. */
const isStarter = (p: RawPlayer): boolean => { const m = /^(\d+):(\d+)$/.exec(String(p.Fp ?? "")); return !!m && Number(m[1]) >= 1; };
const shirtOf = (p: RawPlayer): number | null => { const n = Number(p.Snu); return Number.isFinite(n) && n > 0 && p.Snu !== "" && p.Snu !== null ? n : null; };
const toLine = (p: RawPlayer): PlayerLine => {
  const name = [p.Fn, p.Ln].filter(Boolean).join(" ").trim() || String(p.Pnt ?? "");
  const number = shirtOf(p);
  // Ma trung tinh (ho + so ao) de khop voi nhat ky phut thi dau ghi o GD4b tu nguon khac.
  return { id: name ? canonPlayerId(name, number) : "", name, pos: posOf(p), grid: p.Fp && isStarter(p) ? String(p.Fp) : null, number };
};
export function formationOf(fo: unknown): string | null {
  const s = String(fo ?? "").trim();
  if (/^\d(-\d){1,4}$/.test(s)) return s;
  if (/^\d{3,5}$/.test(s)) return s.split("").join("-");
  return null;
}

/** Mo ta ngan du lieu doi hinh tho: so doi trong Lu va so cau thu da chinh moi doi (de biet thieu o dau). */
export function describeLineupRaw(raw: unknown): string {
  if (raw === null || raw === undefined) return "khong co du lieu (404)";
  const lu = ((raw as { Lu?: RawLineupTeam[] }).Lu ?? []) as RawLineupTeam[];
  if (!Array.isArray(lu) || lu.length === 0) return "chua cong bo (Lu rong)";
  const n = (tnb: number) => { const t = lu.find((x) => Number(x.Tnb) === tnb); return t && Array.isArray(t.Ps) ? `${t.Ps.filter(isStarter).length}/${t.Ps.length}` : "thieu"; };
  return `da chinh/tong nha ${n(1)}, khach ${n(2)}`;
}

/** null neu khong du 11 cau thu da chinh moi doi (hoac sai logic: khong dung 1 thu mon). */
export function normalizeLineups(raw: unknown, homeName: string, awayName: string): FixtureDetail["lineups"] {
  const lu = ((raw as { Lu?: RawLineupTeam[] } | null)?.Lu ?? []) as RawLineupTeam[];
  const side = (tnb: number, teamName: string): LineupSide | null => {
    const t = lu.find((x) => Number(x.Tnb) === tnb);
    if (!t || !Array.isArray(t.Ps)) return null;
    const starters = t.Ps.filter(isStarter).map(toLine);
    if (starters.length !== 11 || starters.some((p) => !p.id)) return null;
    if (new Set(starters.map((p) => p.id)).size !== 11) return null;
    if (starters.every((p) => p.pos !== null) && starters.filter((p) => p.pos === "G").length !== 1) return null;
    return { teamName, formation: formationOf(t.Fo), coach: null, starters, subs: t.Ps.filter((p) => !isStarter(p)).map(toLine) };
  };
  const h = side(1, homeName), a = side(2, awayName);
  return h && a ? { home: h, away: a } : null;
}

const HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*", "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
  "Origin": "https://www.livescore.com", "Referer": "https://www.livescore.com/",
};
/** Moi request toi da 12 giay: khong co thi mot nguon treo se keo ca lan chay (GD2 da mat 2m20s o log 18/12). */
export const REQ_TIMEOUT_MS = 12000;
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

// ---- lich su doi dau (H2H) ----
// API cua LiveScore khong co H2H (moi duong dan deu 404). Du lieu nam trong trang web: __NEXT_DATA__ -> ...event.headToHead.h2h[].events[].
export const LS_WEB = "https://www.livescore.com/en/football";
const WEB_PATH: Record<LeagueCode, string> = {
  EPL: "england/premier-league", LALIGA: "spain/laliga", SERIE_A: "italy/serie-a", BUNDESLIGA: "germany/bundesliga", LIGUE_1: "france/ligue-1",
  C1: "europe/champions-league", C2: "europe/europa-league", C3: "europe/conference-league",
};
const slug = (n: string): string => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
export const lineupsPageUrl = (fx: NormFixture): string => h2hPageUrl(fx).replace(/\/h2h\/$/, "/lineups/");
export const h2hPageUrl = (fx: NormFixture): string => `${LS_WEB}/${WEB_PATH[fx.leagueCode as LeagueCode]}/${slug(fx.homeName)}-vs-${slug(fx.awayName)}/${fx.providerFixtureId}/h2h/`;

interface PageEvent { statusCode?: string; startDateTimeString?: string; homeName?: string; awayName?: string; homeScore?: string; awayScore?: string; stage?: { stageName?: string; countryName?: string; isCup?: boolean } }

interface PageGroup { stage?: { stageName?: string; countryName?: string }; events?: PageEvent[] }
function pageBlock(html: string): { h2h?: PageGroup[]; home?: PageGroup[]; away?: PageGroup[] } | null {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!raw) return null;
  try { return JSON.parse(raw)?.props?.pageProps?.initialEventData?.event?.headToHead ?? null; } catch { return null; }
}

/** Cac tran gan nhat cua tung doi (moi dau truong, bo giao huu), chi tran da xong truoc gio bong lan cua tran sap da. */
export function parseFormPage(html: string, homeName: string, awayName: string, kickoffUtc: string): TeamForm | null {
  const block = pageBlock(html);
  if (!block || !Array.isArray(block.home) || !Array.isArray(block.away)) return null;
  const side = (groups: PageGroup[], team: string): FormMatch[] => groups.flatMap((g) => g.events ?? []).flatMap((e) => {
    const iso = esdToUtcIso(e.startDateTimeString, 0), g1 = goal(e.homeScore), g2 = goal(e.awayScore), h = e.homeName, a = e.awayName;
    const comp = [e.stage?.countryName, e.stage?.stageName].filter(Boolean).join(" ");
    if (!h || !a || !iso || iso >= kickoffUtc || g1 === null || g2 === null || statusOf(e.statusCode) !== "FT" || /friendl/i.test(comp)) return [];
    const atHome = sameClub(h, team);
    if (!atHome && !sameClub(a, team)) return [];
    return [{ date: iso.slice(0, 10), opponent: atHome ? a : h, gf: atHome ? g1 : g2, ga: atHome ? g2 : g1, atHome, competition: comp || null }];
  });
  return { home: side(block.home, homeName), away: side(block.away, awayName) };
}

/** Trang ket qua cua mot doi: https://www.livescore.com/en/football/team/<slug>/<id>/results/ */
export const teamResultsUrl = (name: string, id: string): string => `${LS_WEB}/team/${slug(name)}/${id}/results/`;

/** Duyet moi nut JSON cua trang, gom cac tran co dang {homeName, awayName, startDateTimeString, statusCode, homeScore, awayScore}.
 *  Khong dua vao duong dan co dinh (chua kiem chung cau truc trang doi), nen chiu duoc viec LiveScore doi bo cuc. */
function collectPageEvents(node: unknown, stage: PageEvent["stage"] | undefined, out: PageEvent[], depth = 0): void {
  if (!node || typeof node !== "object" || depth > 40) return;
  if (Array.isArray(node)) { for (const x of node) collectPageEvents(x, stage, out, depth + 1); return; }
  const o = node as Record<string, unknown>;
  if (typeof o.homeName === "string" && typeof o.awayName === "string" && o.startDateTimeString !== undefined) {
    out.push({ ...(o as PageEvent), stage: (o.stage as PageEvent["stage"]) ?? stage });
    return;
  }
  const st = (o.stage && typeof o.stage === "object" ? o.stage : stage) as PageEvent["stage"] | undefined;
  for (const v of Object.values(o)) collectPageEvents(v, st, out, depth + 1);
}

/** Cac tran DA XONG truoc gio bong lan (bo giao huu) cua mot doi, doc tu trang ket qua cua doi do. null = khong co __NEXT_DATA__ / JSON hong. */
export function parseTeamResultsPage(html: string, teamName: string, kickoffUtc: string): FormMatch[] | null {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!raw) return null;
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return null; }
  const evs: PageEvent[] = [];
  collectPageEvents((json as { props?: unknown })?.props ?? json, undefined, evs);
  const seen = new Set<string>(), out: FormMatch[] = [];
  for (const e of evs) {
    const iso = esdToUtcIso(e.startDateTimeString, 0), g1 = goal(e.homeScore), g2 = goal(e.awayScore), h = e.homeName, a = e.awayName;
    const comp = [e.stage?.countryName, e.stage?.stageName].filter(Boolean).join(" ");
    if (!h || !a || !iso || iso >= kickoffUtc || g1 === null || g2 === null || statusOf(e.statusCode) !== "FT" || /friendl/i.test(comp)) continue;
    const atHome = sameClub(h, teamName);
    if (!atHome && !sameClub(a, teamName)) continue;
    const k = `${iso.slice(0, 10)}|${key(h)}|${key(a)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ date: iso.slice(0, 10), opponent: atHome ? a : h, gf: atHome ? g1 : g2, ga: atHome ? g2 : g1, atHome, competition: comp || null });
  }
  return out.sort((x, y) => y.date.localeCompare(x.date));
}

/** null = trang khong co khoi H2H (doi bo cuc / bi chan). Chi nhan tran DA XONG giua dung hai doi, moi nhat truoc. */
export function parseH2HPage(html: string, homeName: string, awayName: string, last = 5): H2HItem[] | null {
  const groups = pageBlock(html)?.h2h;
  if (!Array.isArray(groups)) return null;
  const out: H2HItem[] = [];
  for (const e of groups.flatMap((g) => g.events ?? [])) {
    const iso = esdToUtcIso(e.startDateTimeString, 0), g1 = goal(e.homeScore), g2 = goal(e.awayScore), h = e.homeName, a = e.awayName;
    if (!h || !a || !iso || g1 === null || g2 === null || statusOf(e.statusCode) !== "FT") continue;
    if (!(sameClub(h, homeName) && sameClub(a, awayName)) && !(sameClub(h, awayName) && sameClub(a, homeName))) continue;
    const st = e.stage;
    out.push({ date: iso.slice(0, 10), home: h, away: a, score: `${g1}-${g2}`, competition: (st?.isCup ? st.countryName : st?.stageName) ?? null });
  }
  return out.sort((x, y) => y.date.localeCompare(x.date)).slice(0, last);
}

export class LiveScore {
  readonly name = "livescore" as const;
  private state: QuotaState = { remaining: null, limit: null, used: 0 };
  private fetchImpl: typeof fetch; private base: string; private sleep: (ms: number) => Promise<void>;
  private dayCache = new Map<string, NormFixture[]>();     // ngay dia phuong (tz) -> tran
  private byId = new Map<string, NormFixture>();
  constructor(fetchImpl: typeof fetch = fetch.bind(globalThis), base = LS_BASE, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
    this.fetchImpl = fetchImpl; this.base = base; this.sleep = sleep;
  }
  quota(): QuotaState { return { ...this.state }; }
  known(id: string): NormFixture | undefined { return this.byId.get(id); }

  /** GET co thu lai 3 lan voi loi mang / 429 / 5xx. 404 -> null. 403 -> ProviderError (bi chan). */
  private async get(path: string): Promise<unknown | null> {
    let last = "";
    for (let i = 0; i < 3; i++) {
      this.state.used += 1;
      try {
        const r = await this.fetchImpl(`${this.base}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
        if (r.status === 404) return null;
        if (r.status === 403) throw new ProviderError("livescore", "auth", "403 bi chan");
        if (r.status === 429 || r.status >= 500) { last = String(r.status); await this.sleep(1500 * (i + 1)); continue; }
        if (!r.ok) throw new ProviderError("livescore", "http", String(r.status));
        return await r.json();
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        last = String(e); await this.sleep(1500 * (i + 1));
      }
    }
    throw new ProviderError("livescore", "http", `het lan thu: ${last}`);
  }

  /** Chan doan: goi mot duong dan LiveScore mot lan (khong thu lai), tra ma HTTP + noi dung tho de tim endpoint H2H that. */
  async probe(path: string): Promise<{ status: number; text: string }> {
    this.state.used += 1;
    const r = await this.fetchImpl(`${this.base}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
    return { status: r.status, text: (await r.text()).slice(0, 2000000) };
  }

  private async localDay(compact: string, season: string): Promise<NormFixture[]> {
    const hit = this.dayCache.get(compact);
    if (hit) return hit;
    const j = await this.get(`/date/soccer/${compact}/${LS_TZ_HOURS}?countryCode=VN&locale=en&MCC=INT`);
    if (j === null) throw new ProviderError("livescore", "shape", `khong co lich ngay ${compact}`);
    const list = normalizeDay(j, season);
    this.dayCache.set(compact, list);
    for (const f of list) this.byId.set(f.providerFixtureId, f);
    return list;
  }

  /** Ngay UTC X trai tu 07:00 ngay dia phuong X den 07:00 ngay X+1 -> can hai trang lich. */
  async fixturesOnDate(league: LeagueCode, season: string, dateUtc: string): Promise<NormFixture[]> {
    const d0 = new Date(dateUtc + "T00:00:00Z");
    const a = await this.localDay(ymd(d0), season), b = await this.localDay(ymd(new Date(d0.getTime() + 86400000)), season);
    const seen = new Set<string>();
    return [...a, ...b].filter((f) => f.leagueCode === league && f.kickoffUtc.slice(0, 10) === dateUtc && !seen.has(f.providerFixtureId) && !!seen.add(f.providerFixtureId));
  }

  /** xG sau tran: tim tran theo ten doi + gio da trong lich ngay cua LiveScore, doc /statistics (Stat[].Tnb 1 = nha, 2 = khach, truong Xg). null neu thieu. */
  async xgFor(f: NormFixture): Promise<{ home: number; away: number } | null> {
    const day = await this.fixturesOnDate(f.leagueCode, f.season, f.kickoffUtc.slice(0, 10));
    const hit = day.filter((x) => sameFixture(x, f));
    if (hit.length !== 1) return null;
    const j = await this.get(`/statistics/soccer/${hit[0].providerFixtureId}?locale=en`) as { Stat?: { Tnb?: number | string; Xg?: unknown }[] } | null;
    const of = (n: number): number | null => { const s = j?.Stat?.find((x) => Number(x.Tnb) === n); if (!s || s.Xg === undefined || s.Xg === null || s.Xg === "") return null; const v = Number(s.Xg); return Number.isFinite(v) && v >= 0 ? v : null; };
    const home = of(1), away = of(2);
    return home !== null && away !== null ? { home, away } : null;
  }

  /** Phat goc sau tran (truong Cos trong Stat). CHUA kiem chung voi du lieu that: thieu thi null. */
  async cornersFor(f: NormFixture): Promise<{ home: number; away: number } | null> {
    const hit = (await this.fixturesOnDate(f.leagueCode, f.season, f.kickoffUtc.slice(0, 10))).filter((x) => sameFixture(x, f));
    if (hit.length !== 1) return null;
    const j = await this.get(`/statistics/soccer/${hit[0].providerFixtureId}?locale=en`) as { Stat?: { Tnb?: number | string; Cos?: unknown }[] } | null;
    const of = (n: number) => { const v = j?.Stat?.find((x) => Number(x.Tnb) === n)?.Cos; return v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v); };
    const home = of(1), away = of(2);
    return home !== null && away !== null ? { home, away } : null;
  }

  /** The phat tu tab Summary (/incidents): IT 43 = vang, 44 = vang thu hai (do), 45 = do truc tiep. null = nguon khong co dien bien. */
  async cardsFor(f: NormFixture): Promise<{ minute: number; side: "home" | "away"; player: string; card: string }[] | null> {
    const hit = (await this.fixturesOnDate(f.leagueCode, f.season, f.kickoffUtc.slice(0, 10))).filter((x) => sameFixture(x, f));
    if (hit.length !== 1) return null;
    const j = await this.get(`/incidents/soccer/${hit[0].providerFixtureId}?locale=en`) as { Incs?: Record<string, unknown[]> } | null;
    if (!j?.Incs || !Object.keys(j.Incs).length) return null;
    const names: Record<number, string> = { 43: "Yellow Card", 44: "Second Yellow card", 45: "Red Card" };
    type Inc = { IT?: number; Min?: number; Nm?: number; Pn?: string; Fn?: string; Ln?: string; Incs?: Inc[] };
    const out: { minute: number; side: "home" | "away"; player: string; card: string }[] = [];
    const walk = (e: Inc, parent?: Inc) => {
      const card = names[Number(e.IT)], team = Number(e.Nm ?? parent?.Nm), player = e.Pn ?? [e.Fn, e.Ln].filter(Boolean).join(" ");
      if (card && (team === 1 || team === 2) && player) out.push({ minute: Number(e.Min ?? parent?.Min) || 0, side: team === 1 ? "home" : "away", player, card });
      for (const c of e.Incs ?? []) walk(c, e);
    };
    for (const list of Object.values(j.Incs)) for (const e of list as Inc[]) walk(e);
    return out;
  }

  /** Chan doan doi hinh theo tran (doc boi GD3 de ghi log). */
  lineupDiag = new Map<string, string>();
  async fixtureDetails(ids: string[], opts?: { lineupsOnly?: boolean }): Promise<FixtureDetail[]> {
    // Chi ho tro doi hinh truoc tran (GD3). Chi tiet sau tran (su kien, phut thi dau) chua duoc kiem chung -> khong tra du lieu doan.
    if (!opts?.lineupsOnly) throw new ProviderError("livescore", "shape", "chi tiet sau tran chua ho tro (chi lineupsOnly)");
    const out: FixtureDetail[] = [];
    for (const id of ids) {
      const fx = this.byId.get(id);
      if (!fx) { this.lineupDiag.set(id, "livescore: nguon chua nap lich ngay nen khong biet tran"); continue; }   // khong biet ten doi -> khong ghep duoc
      let raw: unknown | null;
      try { raw = await this.get(`/lineups/soccer/${id}?locale=en`); }
      catch (e) { if (!(e instanceof ProviderError)) throw e; this.lineupDiag.set(id, `livescore: LOI ${e.message}`); continue; }
      this.lineupDiag.set(id, `livescore: ${describeLineupRaw(raw)}`);
      out.push({ providerFixtureId: id, status: fx.status, homeName: fx.homeName, awayName: fx.awayName, goalsHome: fx.goalsHome, goalsAway: fx.goalsAway,
        lineups: raw ? normalizeLineups(raw, fx.homeName, fx.awayName) : null, events: null, players: null, xg: null, stats: null, referee: null });
    }
    return out;
  }

  private pages = new Map<string, Promise<string | null>>();
  /** Trang H2H cua mot tran (gom ca phong do hai doi); tai mot lan, dung chung cho H2H va CT1. */
  private page(fx: NormFixture): Promise<string | null> {
    let p = this.pages.get(fx.providerFixtureId);
    if (!p) {
      p = this.loadPage(fx);
      this.pages.set(fx.providerFixtureId, p);
      p.catch(() => this.pages.delete(fx.providerFixtureId));
    }
    return p;
  }
  private loadPage(fx: NormFixture): Promise<string | null> { return this.loadUrl(h2hPageUrl(fx), "trang H2H"); }
  private async loadUrl(url: string, label: string): Promise<string | null> {
    this.state.used += 1;
    let status: number, html: string;
    try {
      const r = await this.fetchImpl(url, { headers: { ...HEADERS, accept: "text/html", "user-agent": BROWSER_UA }, signal: AbortSignal.timeout(20000) });
      status = r.status; html = status === 200 ? await r.text() : "";
    } catch (e) { throw new ProviderError("livescore", "http", String(e)); }
    if (status === 404) return null;
    if (status === 403 || status === 429) throw new ProviderError("livescore", status === 403 ? "auth" : "rate", `${label} ${status}`);
    if (status !== 200) throw new ProviderError("livescore", "http", `${label} ${status}`);
    return html;
  }
  /** Nguon ten trong tai khac, thu TRUOC trang lineups (LiveScore khong co khoi trong tai o trang/API nao - log 18/12/2026). */
  refereeSource?: (fx: NormFixture) => Promise<string | null>;
  private lineupPages = new Map<string, Promise<string | null>>();
  /** Ten trong tai tu trang LINEUPS cua tran (trang H2H khong co khoi trong tai). Them 1 request moi tran, cache theo tran. null = khong co trang/chua cong bo. */
  async referee(fx: NormFixture): Promise<string | null> {
    if (this.refereeSource) { const r = await this.refereeSource(fx); if (r) return r; }
    let p = this.lineupPages.get(fx.providerFixtureId);
    if (!p) {
      p = this.loadUrl(lineupsPageUrl(fx), "trang lineups");
      this.lineupPages.set(fx.providerFixtureId, p);
      p.catch(() => this.lineupPages.delete(fx.providerFixtureId));
    }
    const html = await p;
    return html === null ? null : parseRefereeFromHtml(html);
  }
  /** null = khong co trang / trang khong co khoi H2H; mang rong = co khoi H2H nhung khong co tran hop le. */
  async headToHead(fx: NormFixture, last = 5): Promise<H2HItem[] | null> {
    const html = await this.page(fx);
    return html === null ? null : parseH2HPage(html, fx.homeName, fx.awayName, last);
  }
  private teamPages = new Map<string, Promise<string | null>>();
  private teamPage(name: string, id: string): Promise<string | null> {
    let p = this.teamPages.get(id);
    if (!p) {
      p = (async () => {
        this.state.used += 1;
        let status: number, html = "";
        try {
          const r = await this.fetchImpl(teamResultsUrl(name, id), { headers: { ...HEADERS, accept: "text/html", "user-agent": BROWSER_UA }, signal: AbortSignal.timeout(20000) });
          status = r.status; if (status === 200) html = await r.text();
        } catch (e) { throw new ProviderError("livescore", "http", String(e)); }
        if (status === 404) return null;
        if (status === 403 || status === 429) throw new ProviderError("livescore", status === 403 ? "auth" : "rate", `trang doi ${status}`);
        if (status !== 200) throw new ProviderError("livescore", "http", `trang doi ${status}`);
        return html;
      })();
      this.teamPages.set(id, p);
      p.catch(() => this.teamPages.delete(id));
    }
    return p;
  }
  /** Phong do mot doi tu trang ket qua cua chinh doi do (moi dau truong, moi nhat truoc). */
  async teamForm(name: string, id: string, kickoffUtc: string): Promise<FormMatch[]> {
    const html = await this.teamPage(name, id);
    return html === null ? [] : parseTeamResultsPage(html, name, kickoffUtc) ?? [];
  }
  /** Phong do hai doi: lay tu trang tran; doi nao thieu (< 10 tran) thi bo sung tu trang ket qua cua doi do. Khong tra null: thieu thi mang ngan/rong, CT1 tu co ve gia tri tham chieu. Chi nem loi khi bi chan / het han muc. */
  async form(fx: NormFixture): Promise<TeamForm> {
    let base: TeamForm = { home: [], away: [] };
    try { const html = await this.page(fx); const f = html === null ? null : parseFormPage(html, fx.homeName, fx.awayName, fx.kickoffUtc); if (f) base = f; }
    catch (e) { if (e instanceof ProviderError && (e.kind === "auth" || e.kind === "rate")) throw e; }
    const fill = async (games: FormMatch[], name: string, id: string | undefined): Promise<FormMatch[]> => {
      if (games.length >= 10 || !id) return games;
      let extra: FormMatch[] = [];
      try { extra = await this.teamForm(name, id, fx.kickoffUtc); } catch (e) { if (e instanceof ProviderError && (e.kind === "auth" || e.kind === "rate")) throw e; }
      const seen = new Set(games.map((g) => `${g.date}|${key(g.opponent)}`));
      return [...games, ...extra.filter((g) => !seen.has(`${g.date}|${key(g.opponent)}`))].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 10);
    };
    return { home: await fill(base.home, fx.homeName, fx.homeTeamId), away: await fill(base.away, fx.awayName, fx.awayTeamId) };
  }
}
