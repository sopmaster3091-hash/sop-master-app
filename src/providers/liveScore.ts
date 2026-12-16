// LiveScore (prod-cdn-public-api.livescore.com): lich tran theo ngay + doi hinh. Them lich su doi dau (H2H) bo sung cho SportAPI. KHONG co keo.
// Cau truc JSON viet theo log thuc te cua probe (khoa Stages/Events/Eid/Esd/Eps/T1/T2, Lu/Ps/Fp/Fo) nhung CHUA chay voi doi hinh truoc tran that.
// Nguyen tac: doc khong chac chan thi tra null (GD3 se cho luot sau), khong doan.
import type { FixtureDetail, FixtureStatus, H2HItem, LeagueCode, LineupSide, NormFixture, PlayerLine, QuotaState } from "./types.ts";
import { ProviderError } from "./types.ts";
import { canonPlayerId } from "./playerKey.ts";
import { sameClub, sameFixture } from "./nameMatch.ts";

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

interface RawTeam { Nm?: string }
interface RawEvent { Eid?: string | number; Eps?: string; Esd?: string | number; T1?: RawTeam[]; T2?: RawTeam[]; Tr1OR?: string | number; Tr2OR?: string | number; Tr1?: string | number; Tr2?: string | number }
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
        homeName: home, awayName: away, goalsHome: status === "FT" || status === "LIVE" ? goal(t1) : null, goalsAway: status === "FT" || status === "LIVE" ? goal(t2) : null,
        ...(ext ? { extra: { kind: ext, finalHome: goal(ev.Tr1), finalAway: goal(ev.Tr2) } } : {}) });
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
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

// ---- lich su doi dau (H2H) ----
/** Duong dan thu theo thu tu; cai nao tra du lieu thi nho lai cho ca lan chay. CHUA kiem chung voi may chu that: chay "kiem-tra-nguon" de xac nhan. */
export const H2H_PATHS = ["head-2-head", "h2h", "head-to-head", "headtohead"];

/** Doc moi su kien co dang {T1[], T2[], Esd, Tr1, Tr2, Eps} o bat ky cho nao trong JSON (cung kieu su kien voi lich ngay), giu lai tran DA XONG giua dung hai doi
 *  nay (hai chieu san), bo chinh tran dang xem, moi nhat truoc, bo trung theo ngay, toi da `last`. Khong doan: thieu ti so hoac sai doi thi bo qua. */
export function normalizeH2H(json: unknown, homeName: string, awayName: string, selfId: string, last = 5): H2HItem[] {
  const found: H2HItem[] = [];
  const walk = (node: unknown, stage: string | null, depth: number): void => {
    if (!node || typeof node !== "object" || depth > 10) return;
    if (Array.isArray(node)) { for (const x of node) walk(x, stage, depth + 1); return; }
    const o = node as Record<string, unknown>;
    if (Array.isArray(o.T1) && Array.isArray(o.T2) && o.Esd !== undefined) {
      const t1 = (o.T1[0] as RawTeam | undefined)?.Nm, t2 = (o.T2[0] as RawTeam | undefined)?.Nm;
      const iso = esdToUtcIso(o.Esd, 0), g1 = goal(o.Tr1), g2 = goal(o.Tr2);
      if (!t1 || !t2 || !iso || g1 === null || g2 === null) return;
      if (String(o.Eid ?? "") === selfId || statusOf(o.Eps) !== "FT") return;
      const straight = sameClub(t1, homeName) && sameClub(t2, awayName), flipped = sameClub(t1, awayName) && sameClub(t2, homeName);
      if (!straight && !flipped) return;      // loai danh sach phong do cua tung doi neu JSON co kem
      found.push({ date: iso.slice(0, 10), home: t1, away: t2, score: `${g1}-${g2}`, competition: stage });
      return;
    }
    const st = typeof o.Snm === "string" ? o.Snm : stage;
    for (const v of Object.values(o)) walk(v, st, depth + 1);
  };
  walk(json, null, 0);
  const seen = new Set<string>();
  return found.sort((a, b) => b.date.localeCompare(a.date)).filter((x) => !seen.has(x.date) && !!seen.add(x.date)).slice(0, last);
}

export class LiveScore {
  readonly name = "livescore" as const;
  private state: QuotaState = { remaining: null, limit: null, used: 0 };
  private fetchImpl: typeof fetch; private base: string; private sleep: (ms: number) => Promise<void>;
  private dayCache = new Map<string, NormFixture[]>();     // ngay dia phuong (tz) -> tran
  private byId = new Map<string, NormFixture>();
  constructor(fetchImpl: typeof fetch = fetch, base = LS_BASE, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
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
        const r = await this.fetchImpl(`${this.base}${path}`, { headers: HEADERS });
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
    const r = await this.fetchImpl(`${this.base}${path}`, { headers: HEADERS });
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

  async fixtureDetails(ids: string[], opts?: { lineupsOnly?: boolean }): Promise<FixtureDetail[]> {
    // Chi ho tro doi hinh truoc tran (GD3). Chi tiet sau tran (su kien, phut thi dau) chua duoc kiem chung -> khong tra du lieu doan.
    if (!opts?.lineupsOnly) throw new ProviderError("livescore", "shape", "chi tiet sau tran chua ho tro (chi lineupsOnly)");
    const out: FixtureDetail[] = [];
    for (const id of ids) {
      const fx = this.byId.get(id);
      if (!fx) continue;                       // khong biet ten doi -> khong ghep duoc
      const raw = await this.get(`/lineups/soccer/${id}?locale=en`);
      out.push({ providerFixtureId: id, status: fx.status, homeName: fx.homeName, awayName: fx.awayName, goalsHome: fx.goalsHome, goalsAway: fx.goalsAway,
        lineups: raw ? normalizeLineups(raw, fx.homeName, fx.awayName) : null, events: null, players: null, xg: null, stats: null, referee: null });
    }
    return out;
  }

  private h2hPath: string | null = null;
  /** H2H cua mot tran: null neu khong duong dan nao ton tai (endpoint chua dung), mang rong neu co phan hoi nhung khong co tran nao hop le. */
  async headToHead(fx: NormFixture, last = 5): Promise<H2HItem[] | null> {
    for (const p of this.h2hPath ? [this.h2hPath] : H2H_PATHS) {
      let j: unknown | null;
      try { j = await this.get(`/${p}/soccer/${fx.providerFixtureId}?locale=en`); }
      catch (e) { if (e instanceof ProviderError && e.kind === "http") continue; throw e; }   // 400/loi la duong dan sai -> thu cai tiep
      if (j === null) continue;
      this.h2hPath = p;
      return normalizeH2H(j, fx.homeName, fx.awayName, fx.providerFixtureId, last);
    }
    return null;
  }
}
