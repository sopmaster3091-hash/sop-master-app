// Keo the qua API: OddsPapi truoc, lay GOP ca giai (odds-by-tournaments, toi da 5 giai/request, 1 lan moi dot GD1);
// tran nao con thieu chap hoac Tai/Xiu thi The Odds API bu (1 credit/loai keo/tran).
import { supabaseAuthHeaders } from "../src/keys.ts";
type Line = { line: number; a: number; b: number };
type Row = { book: string; type: "chap" | "tx"; side: "a" | "b"; line: number; price: number };
export interface CardResult { lines: Line[]; main: Line | null; hcp: Line | null; bookmaker: string | null; url: string | null; why: string[] }

const SPORT: Record<string, string> = { EPL: "soccer_epl", LALIGA: "soccer_spain_la_liga", SERIE_A: "soccer_italy_serie_a",
  BUNDESLIGA: "soccer_germany_bundesliga", LIGUE_1: "soccer_france_ligue_one", C1: "soccer_uefa_champs_league",
  C2: "soccer_uefa_europa_league", C3: "soccer_uefa_europa_conference_league" };
const OP_ID: Record<string, number> = { EPL: 17, LALIGA: 8, SERIE_A: 23, C1: 7 };
const OP_SLUG: Record<string, [string, RegExp]> = { BUNDESLIGA: ["bundesliga", /germany/], LIGUE_1: ["ligue-1", /france/],
  C2: ["uefa-europa-league", /europe|clubs/], C3: ["uefa-europa-conference-league|uefa-conference-league", /europe|clubs/] };
const norm = (s: string) => s.normalize("NFD").toLowerCase().replace(/\b(fc|afc|cf|sc|ac)\b|[^a-z]/g, "");
const hit = (names: string[], x: string) => names.some((n) => { const a = norm(n), b = norm(x); return a.length > 2 && b.length > 2 && (a.includes(b) || b.includes(a)); });

const DOMESTIC = new Set(["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"]);
/** true = goi The Odds API truoc: 5 giai quoc noi, da tre (02:00-11:59 GMT+7) hoac khac T7/CN (T6, T2, da bu).
 *  "Ngay bong da" tinh tu 12:00 GMT+7, nen 02:00 sang T7 van la toi T6. */
export function useOddsApi(league: string, kickoff: string): boolean {
  if (!DOMESTIC.has(league)) return false;
  const t = Date.parse(kickoff), hour = new Date(t + 7 * 3600_000).getUTCHours(), day = new Date(t - 5 * 3600_000).getUTCDay();
  return (hour >= 2 && hour < 12) || (day !== 0 && day !== 6);
}

/** Dong chinh: cung mot nha cai, bien 0.97..1.12, hai gia can nhat; uu tien Pinnacle. */
export function pickMain(rows: Row[], type: "chap" | "tx"): (Line & { book: string }) | null {
  const out: (Line & { book: string })[] = [];
  for (const a of rows) if (a.type === type && a.side === "a") {
    const b = rows.find((r) => r.type === type && r.side === "b" && r.book === a.book && r.line === a.line);
    if (!b) continue;
    const m = 1 / a.price + 1 / b.price;
    if (m >= 0.97 && m <= 1.12) out.push({ book: a.book, line: a.line, a: a.price, b: b.price });
  }
  const pin = out.filter((x) => /pinnacle/i.test(x.book));
  return (pin.length ? pin : out).sort((x, y) => Math.abs(x.a - x.b) - Math.abs(y.a - y.b))[0] ?? null;
}

/** Kho luu cac danh sach it doi (doi, loai keo, giai) giua cac luot chay. */
export interface ListCache { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> }
export function supabaseListCache(url: string, key: string, f: typeof fetch = fetch.bind(globalThis)): ListCache {
  const base = `${url.replace(/\/$/, "")}/rest/v1/api_cache`, h = { ...supabaseAuthHeaders(key), "content-type": "application/json" };
  return {
    async get(k) {
      const since = new Date(Date.now() - 7 * 86400000).toISOString();
      const r = await f(`${base}?${new URLSearchParams({ select: "value", key: `eq.${k}`, updated_at: `gte.${since}` })}`, { headers: h });
      return r.ok ? ((await r.json()) as { value: unknown }[])[0]?.value ?? null : null;
    },
    async set(k, value) {
      await f(`${base}?on_conflict=key`, { method: "POST", headers: { ...h, prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ key: k, value, updated_at: new Date().toISOString() }]) });
    },
  };
}

export class CardOddsApi {
  cache: ListCache | null = null;
  private async list(path: string): Promise<any> {
    const hitc = await this.cache?.get(path).catch(() => null);
    if (hitc) return hitc;
    const v = await this.op(path);
    await this.cache?.set(path, v).catch(() => {});
    return v;
  }
  private oaKey: string; private opKey: string; private f: typeof fetch; private gap: number; private books: string[];
  private events = new Map<string, any[]>();
  private defs: Map<string, any> | null = null; private tours: any[] | null = null; private names: Record<string, string> | null = null;
  private boards = new Map<string, any[]>(); private leagues: string[] = [];
  private oaOff = ""; private opOff = "";
  credits: string | null = null; opRequests = 0;
  constructor(oaKey: string, opKey: string, f: typeof fetch = fetch.bind(globalThis), gap = 1500, books: string[] = ["pinnacle", "bet365"]) {
    this.oaKey = oaKey; this.opKey = opKey; this.f = f; this.gap = gap; this.books = books;
  }

  /** Cac giai co tran trong dot nay: de gom vao it request OddsPapi nhat. */
  prepare(leagues: string[]) { this.leagues = [...new Set(leagues)]; this.boards.clear(); }

  private async oa(path: string): Promise<any> {
    const r = await this.f(`https://api.the-odds-api.com/v4/sports/${path}${path.includes("?") ? "&" : "?"}apiKey=${this.oaKey}`);
    this.credits = r.headers.get("x-requests-remaining") ?? this.credits;
    if (r.status === 401 || r.status === 429) this.oaOff = `The Odds API het credit/sai key (HTTP ${r.status})`;
    if (!r.ok) throw new Error(`The Odds API HTTP ${r.status}`);
    return r.json();
  }
  private async op(path: string): Promise<any> {
    if (this.opOff) throw new Error(this.opOff);
    await new Promise((s) => setTimeout(s, this.gap));
    this.opRequests++;
    const r = await this.f(`https://api.oddspapi.io/v4/${path}${path.includes("?") ? "&" : "?"}apiKey=${this.opKey}`);
    if (r.status === 401 || r.status === 429) this.opOff = `OddsPapi het luot/sai key (HTTP ${r.status})`;
    if (!r.ok) throw new Error(`OddsPapi HTTP ${r.status}`);
    return r.json();
  }

  private async tournamentId(league: string): Promise<number | undefined> {
    if (OP_ID[league]) return OP_ID[league];
    if (!OP_SLUG[league]) return undefined;
    this.tours ??= await this.list("tournaments?sportId=10") as any[];
    const [slug, cat] = OP_SLUG[league];
    return this.tours.find((t) => new RegExp(`^(${slug})$`).test(t.tournamentSlug) && cat.test(t.categorySlug))?.tournamentId;
  }

  /** Toan bo tran cua cac giai da prepare() tu MOT nha cai; goi 1 lan roi dung lai. Loi cung duoc nho de khong goi lap. */
  private async board(book: string): Promise<any[]> {
    let list = this.boards.get(book);
    if (list) return list;
    this.boards.set(book, list = []);
    const ids: number[] = [];
    for (const l of this.leagues) { const id = await this.tournamentId(l); if (id) ids.push(id); }
    for (let i = 0; i < ids.length; i += 5) {
      const d = await this.op(`odds-by-tournaments?tournamentIds=${ids.slice(i, i + 5).join(",")}&bookmaker=${encodeURIComponent(book)}`);
      if (Array.isArray(d)) list.push(...d);
    }
    return list;
  }

  private async fromOddsPapi(book: string, home: string[], away: string[]): Promise<Row[]> {
    if (!this.opKey) throw new Error("thieu ODDSPAPI_KEY");
    const list = await this.board(book);
    if (!list.length) throw new Error(this.opOff || `OddsPapi ${book}: khong co du lieu`);
    this.names ??= await this.list("participants?sportId=10") as Record<string, string>;
    const now = Date.now(), name = (id: unknown) => this.names![String(id)] ?? "";
    const fx = list.find((x) => { const t = Date.parse(x.startTime); return t > now && t - now < 36 * 3600_000 && hit(home, name(x.participant1Id)) && hit(away, name(x.participant2Id)); });
    if (!fx) throw new Error(`OddsPapi ${book}: khong thay tran`);
    this.defs ??= new Map((await this.list("markets?sportId=10") as any[])
      .filter((m) => /card|booking/i.test(m.marketName) && !/half|1st|2nd|player|team|corner/i.test(m.marketName)).map((m) => [String(m.marketId), m]));
    const rows: Row[] = [];
    for (const [bk, b] of Object.entries<any>(fx.bookmakerOdds ?? {})) {
      if (b.suspended) continue;
      for (const [id, m] of Object.entries<any>(b.markets ?? {})) {
        const def = this.defs!.get(id);
        if (!def || m.marketActive === false) continue;
        const chap = /handicap|spread/i.test(def.marketName);
        if (!chap && !/total|over/i.test(def.marketName)) continue;
        for (const [oid, o] of Object.entries<any>(m.outcomes ?? {})) {
          const p = o.players?.["0"], pick = String(def.outcomes?.find((x: any) => String(x.outcomeId) === oid)?.outcomeName ?? "");
          if (!p?.price || p.active === false) continue;
          const side = (chap ? /^(1|home)$/i : /over/i).test(pick) ? "a" : (chap ? /^(2|away)$/i : /under/i).test(pick) ? "b" : null;
          if (side) rows.push({ book: bk, type: chap ? "chap" : "tx", side, line: Number(def.handicap), price: p.price });
        }
      }
    }
    if (!rows.length) throw new Error(`OddsPapi ${book}: khong co keo the`);
    return rows;
  }

  private async fromOddsApi(league: string, home: string[], away: string[], markets: string[]): Promise<Row[]> {
    if (!this.oaKey || this.oaOff) throw new Error(this.oaOff || "thieu ODDS_API_KEY");
    const sport = SPORT[league];
    if (!sport) return [];
    let ev = this.events.get(sport);
    if (!ev) this.events.set(sport, ev = await this.oa(`${sport}/events`));   // khong ton credit
    const e = ev!.find((x) => hit(home, x.home_team) && hit(away, x.away_team) && Date.parse(x.commence_time) - Date.now() < 36 * 3600_000);
    if (!e) throw new Error("The Odds API khong thay tran");
    const d = await this.oa(`${sport}/events/${e.id}/odds?regions=eu&oddsFormat=decimal&markets=${markets.join(",")}`);
    const rows: Row[] = [];
    for (const b of d.bookmakers ?? []) for (const m of b.markets ?? []) for (const o of m.outcomes ?? []) {
      const chap = m.key === "alternate_spreads_cards";
      const side = chap ? (o.name === e.home_team ? "a" : "b") : (o.name === "Over" ? "a" : "b");
      // Chap: luu theo dong cua doi NHA; dong doi khach dao dau.
      rows.push({ book: b.title, type: chap ? "chap" : "tx", side, line: chap && side === "b" ? 0 - o.point : o.point, price: o.price });
    }
    return rows;
  }

  async forMatch(m: { league: string; home: string[]; away: string[]; kickoff?: string; papiOnly?: boolean }): Promise<CardResult> {
    const why: string[] = [];
    let tx: ReturnType<typeof pickMain> = null, hc: ReturnType<typeof pickMain> = null;
    // Tran thuoc The Odds API: chi chuyen sang OddsPapi khi thieu khoa hoac het han muc.
    let oddsApiOnly = false;
    if (m.kickoff && useOddsApi(m.league, m.kickoff) && this.oaKey && !this.oaOff) {
      try {
        const rows = await this.fromOddsApi(m.league, m.home, m.away, ["alternate_spreads_cards", "alternate_totals_cards"]);
        tx = pickMain(rows, "tx"); hc = pickMain(rows, "chap");
      } catch (e) { why.push((e as Error).message); }
      oddsApiOnly = !this.oaOff;
    }
    if (!oddsApiOnly && !this.leagues.includes(m.league)) this.prepare([...this.leagues, m.league]);
    for (const book of oddsApiOnly ? [] : this.books) {
      if (tx && hc) break;
      try {
        const rows = await this.fromOddsPapi(book, m.home, m.away);
        tx ??= pickMain(rows, "tx"); hc ??= pickMain(rows, "chap");
      } catch (e) { why.push((e as Error).message); }
    }
    if (!oddsApiOnly && !m.papiOnly && (!tx || !hc)) {
      try {
        const need = [...(hc ? [] : ["alternate_spreads_cards"]), ...(tx ? [] : ["alternate_totals_cards"])];
        const rows = await this.fromOddsApi(m.league, m.home, m.away, need);
        tx ??= pickMain(rows, "tx"); hc ??= pickMain(rows, "chap");
      } catch (e) { why.push((e as Error).message); }
    }
    const strip = (x: (Line & { book: string }) | null): Line | null => x && { line: x.line, a: x.a, b: x.b };
    return { lines: tx ? [strip(tx)!] : [], main: strip(tx), hcp: strip(hc), bookmaker: (tx ?? hc)?.book ?? null, url: null, why };
  }
}
