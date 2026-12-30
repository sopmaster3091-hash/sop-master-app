// GD2 (goc): lay Chap goc + Tai/Xiu goc tu kqbd.mobi, luu snapshot T3H/T2H vao extra_odds_snapshots va dien cot goc cua match_side_markets cho giao dien.
// Loi nguon (mang, bi chan, doi cau truc) -> bo qua, KHONG lam hong GD2/GD3. Khong doan: tran khong ghep duoc thi de trong (D1).
import { fetchKqbdRows, kqbdCornersFor } from "../../extra/kqbdCorners.ts";
import type { KqbdPage } from "../../extra/kqbdCorners.ts";
import { snapshotRows, linesFromSnapshots, evaluateExtraTracking } from "../../extra/tracking.ts";
import type { ExtraSnapshotRow, ExtraStage, MuPair } from "../../extra/tracking.ts";
import { extraLockinInfo } from "../../extra/lockin.ts";
import { buildCornerStats } from "../../extra/history.ts";
import type { CornerRow } from "../../extra/history.ts";
import { expectedCards } from "../../engine/ccri.ts";
import type { StyleTag } from "../../engine/context.ts";
import { useOddsApi } from "../../extra/cardOddsApi.ts";
import { expectedCorners, tiltCornersByGoals } from "../../extra/cornersCards.ts";
import { candidateCode } from "../../engine/market.ts";
import type { ExtraLine } from "../../extra/extraOdds.ts";
import type { BaselineRow, Repo } from "../repo.ts";
import { supabaseAuthHeaders } from "../keys.ts";
import { clubIdsFromMatchId } from "./tracking.ts";

export interface SideDb {
  upsertSide(row: Record<string, unknown>): Promise<void>;
  upsertExtraSnapshots(rows: Record<string, unknown>[]): Promise<void>;
  snapshotsFor(matchId: string, stage: string, kind?: "CORNER" | "CARD"): Promise<ExtraSnapshotRow[]>;
  movementOf(matchId: string): Promise<Record<string, unknown>[]>;
  upsertCornerHistory?(rows: Record<string, unknown>[]): Promise<void>;
  /** GD3: gia goc moi nhat da luu (moc gan gio da nhat). */
  latestCornerLines?(matchId: string): Promise<ExtraLine[]>;
  /** GD3: lich su goc cua cac CLB (team = club_id), moi nhat truoc. */
  cornerHistory?(teams: string[]): Promise<CornerRow[]>;
  /** GD3: keo Tai/Xiu the (match_side_markets) va TB pham loi moi tran cua giai. */
  cardLines?(matchId: string): Promise<ExtraLine[]>;
  leagueFouls?(league: string): Promise<number | null>;
}

export class SupabaseSideDb implements SideDb {
  private url: string; private key: string; private f: typeof fetch;
  constructor(url: string, key: string, f: typeof fetch = fetch.bind(globalThis)) { this.url = url.replace(/\/$/, ""); this.key = key; this.f = f; }
  private h(extra: Record<string, string> = {}) { return { ...supabaseAuthHeaders(this.key), "content-type": "application/json", ...extra }; }
  private async select<T>(table: string, q: Record<string, string>): Promise<T[]> {
    const r = await this.f(`${this.url}/rest/v1/${table}?${new URLSearchParams(q).toString()}`, { headers: this.h() });
    if (!r.ok) throw new Error(`supabase select ${table}: ${r.status} ${(await r.text().catch(() => "")).slice(0, 300)}`);
    return (await r.json()) as T[];
  }
  private async upsert(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<void> {
    if (rows.length === 0) return;
    const r = await this.f(`${this.url}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, { method: "POST", headers: this.h({ prefer: "resolution=merge-duplicates,return=minimal" }), body: JSON.stringify(rows) });
    if (!r.ok) throw new Error(`supabase upsert ${table}: ${r.status} ${(await r.text()).slice(0, 300)}`);
  }
  upsertSide(row: Record<string, unknown>) { return this.upsert("match_side_markets", [{ ...row, updated_at: new Date().toISOString() }], "match_id"); }
  upsertExtraSnapshots(rows: Record<string, unknown>[]) { return this.upsert("extra_odds_snapshots", rows, "match_id,stage,kind,market,line,bookmaker"); }
  async snapshotsFor(matchId: string, stage: string, kind: "CORNER" | "CARD" = "CORNER") {
    return this.select<ExtraSnapshotRow>("extra_odds_snapshots", { select: "match_id,stage,captured_at,kind,market,line,price_a,price_b,bookmaker", match_id: `eq.${matchId}`, stage: `eq.${stage}`, kind: `eq.${kind}`, limit: "50" })
      .then((rows) => rows.map((r) => ({ ...r, line: Number(r.line), price_a: Number(r.price_a), price_b: Number(r.price_b) })));
  }
  async movementOf(matchId: string) {
    const rows = await this.select<{ odds_movement: Record<string, unknown>[] | null }>("match_side_markets", { select: "odds_movement", match_id: `eq.${matchId}`, limit: "1" });
    return Array.isArray(rows[0]?.odds_movement) ? rows[0].odds_movement! : [];
  }
  async latestCornerLines(matchId: string): Promise<ExtraLine[]> {
    const rows = (await this.select<ExtraSnapshotRow>("extra_odds_snapshots", { select: "match_id,stage,captured_at,kind,market,line,price_a,price_b,bookmaker", match_id: `eq.${matchId}`, stage: "in.(CLOSING,T30M,T1H,T2H,T3H)", kind: "eq.CORNER", limit: "100" }))
      .map((r) => ({ ...r, line: Number(r.line), price_a: Number(r.price_a), price_b: Number(r.price_b) }));
    const pick = (["CLOSING", "T30M", "T1H", "T2H", "T3H"] as const).find((s) => rows.some((r) => r.stage === s));
    return linesFromSnapshots(rows.filter((r) => r.stage === pick));
  }
  async cornerHistory(teams: string[]): Promise<CornerRow[]> {
    const rows = await this.select<CornerRow>("team_corner_history", { select: "team,match_date,opponent,corners_for,corners_against", team: `in.(${teams.join(",")})`, order: "match_date.desc", limit: "60" });
    return rows.map((r) => ({ ...r, corners_for: Number(r.corners_for), corners_against: Number(r.corners_against) }));
  }
  async cardLines(matchId: string): Promise<ExtraLine[]> {
    const [r] = await this.select<Record<string, number | null>>("match_side_markets", { select: "card_ou_line,card_odds_over,card_odds_under,card_handicap_line,card_odds_home,card_odds_away", match_id: `eq.${matchId}`, limit: "1" });
    const out: ExtraLine[] = [];
    if (r && r.card_ou_line !== null && r.card_odds_over && r.card_odds_under) out.push({ kind: "CARD", market: "OU", line: Number(r.card_ou_line), a: Number(r.card_odds_over), b: Number(r.card_odds_under), bookmaker: "CARD" });
    // card_handicap_line luu theo doi NHA (am = nha chap), cung quy uoc engine
    if (r && r.card_handicap_line !== null && r.card_odds_home && r.card_odds_away) out.push({ kind: "CARD", market: "AH", line: Number(r.card_handicap_line), a: Number(r.card_odds_home), b: Number(r.card_odds_away), bookmaker: "CARD" });
    return out;
  }
  async leagueFouls(league: string): Promise<number | null> {
    const rows = await this.select<{ hf: number | null; af: number | null }>("match_card_history", { select: "hf,af", league_code: `eq.${league}`, limit: "1000" });
    const xs = rows.filter((r) => r.hf !== null && r.af !== null).map((r) => Number(r.hf) + Number(r.af));
    return xs.length >= 20 ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
  }
  upsertCornerHistory(rows: Record<string, unknown>[]) { return this.upsert("team_corner_history", rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), "team,match_date"); }
}

/** Cot goc cua match_side_markets. Engine: so am = nha chap; giao dien (bongdaInfo): so duong = nha chap -> doi dau. Gia thap phan. */
export function sideRowFromLines(matchId: string, lines: ExtraLine[]): Record<string, unknown> | null {
  const ah = lines.find((l) => l.kind === "CORNER" && l.market === "AH"), ou = lines.find((l) => l.kind === "CORNER" && l.market === "OU");
  if (!ah && !ou) return null;
  const row: Record<string, unknown> = { match_id: matchId };
  if (ah) Object.assign(row, { corner_handicap_line: ah.line === 0 ? 0 : -ah.line, corner_odds_home: ah.a, corner_odds_away: ah.b });
  if (ou) Object.assign(row, { corner_ou_line: ou.line, corner_odds_over: ou.a, corner_odds_under: ou.b });
  return row;
}

/** Moc luu gia goc/the theo so phut con lai, cung cua so voi keo chinh. Ngoai cua so -> null. */
export function extraStage(minutes: number): ExtraStage | null {
  const windows: [ExtraStage, number, number][] = [["T3H", 180, 135], ["T2H", 120, 80], ["T1H", 60, 30], ["T30M", 30, 15], ["CLOSING", 15, 0]];
  return windows.find(([, max, min]) => minutes <= max && minutes > min)?.[0] ?? null;
}

/** Gia mo (moc G1): da luu thi giu nguyen; loai keo nao chua co thi lay tu `seed` va luu lai. */
async function openLines(db: SideDb, matchId: string, kind: "CORNER" | "CARD", seed: ExtraLine[], now: Date): Promise<ExtraLine[]> {
  const saved = linesFromSnapshots(await db.snapshotsFor(matchId, "G1", kind));
  const add = seed.filter((l) => l.kind === kind && !saved.some((s) => s.market === l.market));
  if (add.length) await db.upsertExtraSnapshots(snapshotRows(matchId, "G1", add, now) as unknown as Record<string, unknown>[]);
  return [...saved, ...add];
}

/** Gia mo so voi gia hien tai. Dong da doi van so, ghi kem dong luc mo (openLine, am = nha chap) de giao dien hien ro. */
function extraMoves(group: "corner" | "card", open: ExtraLine[], now: ExtraLine[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const c of now) {
    if (c.kind !== (group === "corner" ? "CORNER" : "CARD")) continue;
    const o = open.find((x) => x.kind === c.kind && x.market === c.market);
    if (!o) continue;
    const moved = o.line === c.line ? {} : { openLine: o.line };
    const [la, lb] = c.market === "AH" ? ["AH home", "AH away"] : ["Over", "Under"];
    out.push({ group, label: la, open: o.a, now: c.a, ...moved }, { group, label: lb, open: o.b, now: c.b, ...moved });
  }
  return out;
}
export const cornerMovement = (open: ExtraLine[], now: ExtraLine[]) => extraMoves("corner", open, now);
export const cardMovement = (open: ExtraLine[], now: ExtraLine[]) => extraMoves("card", open, now);

export interface SideDeps { repo: Repo; db: SideDb; now: Date; fetchRows?: () => Promise<KqbdPage>; horizonHours?: number }
export interface SideReport { considered: number; matched: number; written: number; snapshots: number; skipped: { match: string; reason: string }[]; error: string | null }

export async function runSideMarkets(d: SideDeps): Promise<SideReport> {
  const rep: SideReport = { considered: 0, matched: 0, written: 0, snapshots: 0, skipped: [], error: null };
  const iso = (ms: number) => new Date(d.now.getTime() + ms).toISOString().replace("Z", "+00:00");
  const baselines = await d.repo.baselinesSince(iso(0), iso((d.horizonHours ?? 30) * 3600000));
  rep.considered = baselines.length;
  if (baselines.length === 0) return rep;                 // khong co tran nao thi khong tai trang
  let page: KqbdPage;
  try { page = await (d.fetchRows ?? (() => fetchKqbdRows()))(); }
  catch (x) { rep.error = x instanceof Error ? x.message : String(x); return rep; }

  const clubs = new Map((await d.repo.loadClubs()).map((c) => [c.club_id, c.club_name]));
  const aliases = Object.entries(await d.repo.loadAliases());
  const namesOf = (id: string, own: string): string[] => [...new Set([own, clubs.get(id), ...aliases.filter(([, cid]) => cid === id).map(([a]) => a)].filter((x): x is string => !!x))];

  for (const b of baselines) {
    const ids = clubIdsFromMatchId(b.match_id, b.league_code);
    if (!ids) { rep.skipped.push({ match: b.match_id, reason: "ma tran khong tach duoc CLB" }); continue; }
    const kickoffUtc = new Date(b.kickoff_time_gmt7);
    const r = kqbdCornersFor(page.rows, { kickoffUtc, home: namesOf(ids.home, b.home_team), away: namesOf(ids.away, b.away_team) });
    const row = sideRowFromLines(b.match_id, r.lines);
    if (!row) { rep.skipped.push({ match: b.match_id, reason: r.why.join("; ") || "khong co keo goc" }); continue; }
    rep.matched++;
    try {
      const stage = extraStage((kickoffUtc.getTime() - d.now.getTime()) / 60000);
      if (stage) { const snaps = snapshotRows(b.match_id, stage, r.lines.filter((l) => l.kind === "CORNER"), d.now); await d.db.upsertExtraSnapshots(snaps as unknown as Record<string, unknown>[]); rep.snapshots += snaps.length; }
      const t3h = linesFromSnapshots(await d.db.snapshotsFor(b.match_id, "T3H"));
      const open = await openLines(d.db, b.match_id, "CORNER", t3h.length ? t3h : r.lines, d.now);
      const mv = cornerMovement(open, r.lines);
      if (mv.length) row.odds_movement = [...(await d.db.movementOf(b.match_id)).filter((m) => (m.group ?? "full") !== "corner"), ...mv];
      await d.db.upsertSide(row); rep.written++;
    } catch (x) { rep.skipped.push({ match: b.match_id, reason: `ghi loi: ${x instanceof Error ? x.message : x}` }); }
  }
  return rep;
}

// ------------------------------------------------------------------ Keo THE
type CardQuote = { line: number; a: number; b: number } | null | undefined;
/** Lay keo the o GD2 (T-2h) va T-30p; GD1 lay o baseline. Moi moc chi THU mot lan (ca khi loi/chua co keo) de giu han muc API free.
 *  Cot card_* giu gia MOI NHAT (giong goc); gia mo nam o moc G1 va trong odds_movement. */
export async function runCardMovement(d: { repo: Repo; db: SideDb; now: Date; prepare?: (leagues: string[]) => void; fetchCards: (m: { league: string; home: string[]; away: string[]; kickoff: string; papiOnly?: boolean }) => Promise<{ main: CardQuote; hcp?: CardQuote }> }): Promise<{ written: number; skipped: string[] }> {
  const rep = { written: 0, skipped: [] as string[] };
  const iso = (ms: number) => new Date(d.now.getTime() + ms).toISOString().replace("Z", "+00:00");
  const rows = await d.repo.baselinesSince(iso(0), iso(3 * 3600000));
  const minutes = (k: string) => (new Date(k).getTime() - d.now.getTime()) / 60000;
  const due: { b: (typeof rows)[number]; stage: "T2H" | "T30M"; extra?: boolean }[] = rows.flatMap((b) => {
    const stage = extraStage(minutes(b.kickoff_time_gmt7));
    return stage === "T2H" || stage === "T30M" ? [{ b, stage }] : [];
  });
  if (!due.length) return rep;
  const papi = (b: (typeof rows)[number]) => !useOddsApi(String(b.league_code), b.kickoff_time_gmt7);
  // Luot T-30p da goi OddsPapi: lay kem GD2 (ghi nhan T2H) cho cac tran OddsPapi con lai trong 3 gio, khong ton them request.
  let callsPapi = false;
  for (const x of due) if (x.stage === "T30M" && papi(x.b) && !(await d.db.movementOf(x.b.match_id)).some((m) => m.group === "card_try" && m.label === "T30M")) callsPapi = true;
  if (callsPapi) for (const b of rows) if (papi(b) && minutes(b.kickoff_time_gmt7) > 30 && !due.some((x) => x.b.match_id === b.match_id && x.stage === "T2H")) due.push({ b, stage: "T2H", extra: true });
  d.prepare?.(due.filter(({ b }) => papi(b)).map(({ b }) => String(b.league_code)));
  const clubs = new Map((await d.repo.loadClubs()).map((c) => [c.club_id, c.club_name]));
  const aliases = Object.entries(await d.repo.loadAliases());
  const namesOf = (id: string, own: string): string[] => [...new Set([own, clubs.get(id), ...aliases.filter(([, cid]) => cid === id).map(([a]) => a)].filter((x): x is string => !!x))];
  for (const { b, stage, extra } of due) {
    try {
      if ((await d.db.movementOf(b.match_id)).some((m) => m.group === "card_try" && m.label === stage)) continue;
      const ids = clubIdsFromMatchId(b.match_id, b.league_code);
      if (!ids) { rep.skipped.push(`${b.match_id}: ma tran khong tach duoc CLB`); continue; }
      // Danh dau TRUOC khi goi API (giao dien bo qua nhom card_try). Luot lay kem chi danh dau khi co keo.
      const mark = async () => d.db.upsertSide({ match_id: b.match_id, odds_movement: [...(await d.db.movementOf(b.match_id)), { group: "card_try", label: stage }] });
      if (!extra) await mark();
      const q = await d.fetchCards({ league: b.league_code, home: namesOf(ids.home, b.home_team), away: namesOf(ids.away, b.away_team), kickoff: b.kickoff_time_gmt7, papiOnly: extra });
      const now: ExtraLine[] = [];
      if (q.hcp) now.push({ kind: "CARD", market: "AH", ...q.hcp, bookmaker: "CARD" });
      if (q.main) now.push({ kind: "CARD", market: "OU", ...q.main, bookmaker: "CARD" });
      if (!now.length) { rep.skipped.push(`${b.match_id}: khong co keo the`); continue; }
      if (extra) await mark();
      // Luu gia mo TRUOC khi ghi de cot card_*.
      const before = (await d.db.cardLines?.(b.match_id)) ?? [];
      const open = await openLines(d.db, b.match_id, "CARD", [...before, ...now.filter((n) => !before.some((x) => x.market === n.market))], d.now);
      const mv = cardMovement(open, now);
      const old = await d.db.movementOf(b.match_id);
      const row: Record<string, unknown> = { match_id: b.match_id,
        odds_movement: [...old.filter((m) => !(m.group === "card" && mv.some((x) => x.label === m.label))), ...mv] };
      if (q.hcp) Object.assign(row, { card_handicap_line: q.hcp.line, card_odds_home: q.hcp.a, card_odds_away: q.hcp.b });
      if (q.main) Object.assign(row, { card_ou_line: q.main.line, card_odds_over: q.main.a, card_odds_under: q.main.b });
      await d.db.upsertSide(row);
      await d.db.upsertExtraSnapshots(snapshotRows(b.match_id, stage, now, d.now) as unknown as Record<string, unknown>[]);
      rep.written++;
    } catch (x) { rep.skipped.push(`${b.match_id}: ${x instanceof Error ? x.message : x}`); }
  }
  return rep;
}

// ------------------------------------------------------------------ Bien dong keo TOAN TRAN (nhom "full")
// Truoc day chi co nhom "corner" duoc ghi vao odds_movement, nen the Bien dong keo cua tran khong co keo goc luon hien "Chua co du lieu".
// Mo cua = anh chup T3H (G2A), hien tai = anh chup moi nhat. Chap va Tai/Xiu chi so gia khi CUNG dong; doi dong thi them mot dong "dong keo".
type SnapLike = { handicap: number | null; odds_home: number | null; odds_away: number | null; overunder: number | null; odds_over: number | null; odds_under: number | null; odds_1x2: { odds?: { home?: number; draw?: number; away?: number } } | null };
const f2 = (x: number): string => (x > 0 ? "+" : "") + x.toFixed(2);
const hk = (d: number | null | undefined): number | null => (d === null || d === undefined ? null : Math.round((d - 1) * 1000) / 1000);   // cung kieu Hong Kong voi the GD1/GD2
export function fullMovement(open: SnapLike, now: SnapLike): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const add = (label: string, o: number | null, n: number | null) => { if (o !== null && n !== null && Number.isFinite(o) && Number.isFinite(n)) out.push({ group: "full", label, open: o, now: n }); };
  const ox = open.odds_1x2?.odds, nx = now.odds_1x2?.odds;
  if (ox && nx) { add("1X2 Home", ox.home ?? null, nx.home ?? null); add("1X2 Draw", ox.draw ?? null, nx.draw ?? null); add("1X2 Away", ox.away ?? null, nx.away ?? null); }
  if (open.handicap !== null && now.handicap !== null) {
    if (open.handicap === now.handicap) { add(`AH Home ${f2(now.handicap)}`, hk(open.odds_home), hk(now.odds_home)); add(`AH Away ${f2(-now.handicap)}`, hk(open.odds_away), hk(now.odds_away)); }
    else add("AH line (home)", open.handicap, now.handicap);
  }
  if (open.overunder !== null && now.overunder !== null) {
    if (open.overunder === now.overunder) { add(`Over ${now.overunder.toFixed(2)}`, hk(open.odds_over), hk(now.odds_over)); add(`Under ${now.overunder.toFixed(2)}`, hk(open.odds_under), hk(now.odds_under)); }
    else add("O/U line", open.overunder, now.overunder);
  }
  return out;
}

const LATEST_STAGES = ["CLOSING", "T30M", "T1H", "T2H"] as const;
/** Ghi movement toan tran cho cac tran sap da (khong phu thuoc co keo goc hay khong). Giu nguyen cac nhom khac (corner/card). */
export async function runFullMovement(d: { repo: Repo; db: SideDb; now: Date; horizonHours?: number }): Promise<{ considered: number; written: number; skipped: string[] }> {
  const rep = { considered: 0, written: 0, skipped: [] as string[] };
  const iso = (ms: number) => new Date(d.now.getTime() + ms).toISOString().replace("Z", "+00:00");
  const baselines = await d.repo.baselinesSince(iso(-30 * 60000), iso((d.horizonHours ?? 30) * 3600000));
  rep.considered = baselines.length;
  for (const b of baselines) {
    try {
      const open = await d.repo.oddsSnapshot(b.match_id, "T3H", "CONSENSUS");
      let cur: Awaited<ReturnType<Repo["oddsSnapshot"]>> = null;
      for (const st of LATEST_STAGES) { cur = await d.repo.oddsSnapshot(b.match_id, st, "CONSENSUS"); if (cur) break; }
      if (!open || !cur) { rep.skipped.push(`${b.match_id}: ${!open ? "chua co moc T3H" : "chua co moc thu hai"}`); continue; }
      const mv = fullMovement(open as unknown as SnapLike, cur as unknown as SnapLike);
      if (mv.length === 0) { rep.skipped.push(`${b.match_id}: khong co keo cung dong de so`); continue; }
      const old = await d.db.movementOf(b.match_id);
      await d.db.upsertSide({ match_id: b.match_id, odds_movement: [...old.filter((m) => (m.group ?? "full") !== "full"), ...mv] });
      rep.written++;
    } catch (x) { rep.skipped.push(`${b.match_id}: ${x instanceof Error ? x.message : x}`); }
  }
  return rep;
}

// ------------------------------------------------------------------ GD3: goc vao nhan E-08 / SP_Edge / payload (CHUA vao Tang 1-2)
export interface ExtraInputs { lines: ExtraLine[]; corners: MuPair | null; cards?: MuPair | null;
  /** Dau vao de GD3 tinh lai the theo loi choi va boi canh (cardMu). */
  cardBase?: { payload: unknown; leagueFouls: number | null } | null }

export const CARD_HCP_EDGE_MIN = 0.5; // chap the: |Fair - dong nha cai| tu 0.5 the
/** He so loi choi len so pham loi cua tung doi. DE XUAT, chua backtest. Nhieu nhan thi nhan don, kep 0.90..1.12. */
export const STYLE_FOUL: Record<StyleTag, number> = { pressing: 1.05, lowblock: 1.08, counter: 1.05, possession: 0.92 };
const styleFoul = (tags: StyleTag[] | null | undefined): number => Math.min(1.12, Math.max(0.9, (tags ?? []).reduce((p, t) => p * STYLE_FOUL[t], 1)));
const DERBIES: [RegExp, RegExp][] = [
  [/arsenal/, /tottenham/], [/liverpool/, /everton/], [/manchester united/, /manchester city/], [/liverpool/, /manchester united/],
  [/real madrid/, /barcelona/], [/real madrid/, /atl[eé]tico/], [/sevilla/, /betis/], [/\binter(nazionale)?\b/, /\bac milan|^milan/], [/roma/, /lazio/], [/juventus/, /torino/],
  [/dortmund/, /schalke/], [/dortmund/, /bayern/], [/marseille/, /paris/], [/lyon/, /saint.?[eé]tienne/],
];
export const isDerby = (home: string, away: string): boolean => {
  const h = home.toLowerCase(), a = away.toLowerCase();
  return DERBIES.some(([x, y]) => (x.test(h) && y.test(a)) || (y.test(h) && x.test(a)));
};
/** Tension: binh thuong 1.00; dua vo dich / tru hang (he so CT6) 1.10..1.20; derby 1.15. Lay gia tri lon nhat, khong cong don. */
export function tensionOf(motivationFactor: number, derby: boolean): number {
  const m = motivationFactor > 1 ? Math.min(1.2, Math.max(1.1, motivationFactor)) : 1;
  return Math.max(m, derby ? 1.15 : 1);
}
/** Fair_Card_Handicap (the nha - the khach) - dong nha cai quy ra hieu so (= -line). Duong: nha bi nhieu the hon muc nha cai dat. */
export function cardHcpEdge(mu: MuPair, line: number): number { return mu.home - mu.away + line; }

export const CARD_LINE_GAP_MIN = 1;   // the ky vong phai lech dong nha cai tu 1.0 the tro len
/** Ung vien goc (Chap, Tai/Xiu) va the (chi Tai/Xiu: chua co ty le chia the nha/khach nen khong tinh chap the). */
export function extraCandidatesFor(extra: ExtraInputs | null | undefined) {
  if (!extra || !extra.lines.length) return [];
  const t = evaluateExtraTracking({ mu: { corners: extra.corners, cards: extra.cards ?? null }, cur: extra.lines });
  const total = extra.cards ? extra.cards.home + extra.cards.away : null;
  return t.candidates.filter((c) => Number.isFinite(c.edge) &&
    (c.market !== "CARD_OU" || (total !== null && (c.selection === "OVER" ? total - c.line : c.line - total) >= CARD_LINE_GAP_MIN)) &&
    (c.market !== "CARD_AH" || (!!extra.cards && (c.selection === "HOME" ? 1 : -1) * cardHcpEdge(extra.cards, c.line) >= CARD_HCP_EDGE_MIN)))
    // the khong phai keo ung ho doi nao: khong bi loai theo gay truc doc / dich chuyen keo ban thang
    .map((c) => (c.market === "CARD_AH" ? { ...c, backs: null } : c));
}

/** The ky vong theo DIEM THE (vang 1, do 2). Pham loi doi (da co decay tu GD1) nhan he so loi choi; chia the theo ty le pham loi. */
export function cardMu(payload: unknown, leagueAvgFouls: number | null, styles?: { home: StyleTag[] | null; away: StyleTag[] | null }, tension = 1): MuPair | null {
  const i = (payload as { ccri?: { inputs?: { yellowRefAvg?: number; redRefAvg?: number; foulsHome?: number; foulsAway?: number } } } | null | undefined)?.ccri?.inputs;
  if (!i || !leagueAvgFouls || ![i.yellowRefAvg, i.redRefAvg, i.foulsHome, i.foulsAway].every((x) => Number.isFinite(x))) return null;
  const h = i.foulsHome! * styleFoul(styles?.home), a = i.foulsAway! * styleFoul(styles?.away);
  const total = expectedCards(i.yellowRefAvg!, 2 * i.redRefAvg!, h + a, leagueAvgFouls, tension);
  return total > 0 && h + a > 0 ? { home: (total * h) / (h + a), away: (total * a) / (h + a) } : null;
}

/** Gia goc da luu + ky vong goc tu lich su (>= 5 tran moi doi, neu khong thi null). Khong co gia goc thi null. */
export async function loadExtraInputs(db: SideDb, b: BaselineRow, cl: { home: string; away: string }): Promise<ExtraInputs | null> {
  const lines = db.latestCornerLines ? await db.latestCornerLines(b.match_id) : [];
  const cardLines = db.cardLines ? await db.cardLines(b.match_id) : [];
  const fouls = cardLines.length && db.leagueFouls ? await db.leagueFouls(String(b.league_code)) : null;
  const cards = cardLines.length ? cardMu(b.baseline_payload, fouls) : null;
  if (lines.length === 0 && !cardLines.length) return null;
  lines.push(...cardLines);
  const st = buildCornerStats(db.cornerHistory ? await db.cornerHistory([cl.home, cl.away]) : [], new Date(b.kickoff_time_gmt7));
  const h = st.of(cl.home), a = st.of(cl.away);
  const base = h && a ? expectedCorners({ homeFor: h.for, homeAgainst: h.against, awayFor: a.for, awayAgainst: a.against }, 1, 1) : null;
  // Nghieng theo xG nen GD1 (lambda): tran chu nha ap dao thi goc nha > goc khach, khop voi chap goc cua nha cai. Thieu xG nen -> giu nguyen.
  const lh = Number(b.xg_home_baseline), la = Number(b.xg_away_baseline);
  const corners = base ? tiltCornersByGoals(base, { home: lh, away: la }) : null;
  return { lines, corners, cards, cardBase: cardLines.length ? { payload: b.baseline_payload, leagueFouls: fouls } : null };
}

export interface ExtraForLockin { codes: string[]; labels: string[]; payload: Record<string, unknown> | null; spCorner: { market_code: string; edge: number; odds: number; meets_tier2: boolean } | null }
/** Ham thuan cho evaluateMatch. Chi tham khao: ung vien goc/the KHONG duoc dua vao assignTiers vi tat toan Tang chua ho tro goc/the. */
export function extraForLockin(i: { ccri: number | null; spReview: boolean; extra: ExtraInputs | null | undefined }): ExtraForLockin {
  if (!i.extra || i.extra.lines.length === 0) return { codes: [], labels: [], payload: null, spCorner: null };
  const t = evaluateExtraTracking({ mu: { corners: i.extra.corners, cards: i.extra.cards ?? null }, cur: i.extra.lines });
  const info = extraLockinInfo({ ccri: i.ccri, spReview: i.spReview, cands: t.candidates });
  const top = [...t.candidates].sort((x, y) => y.edge - x.edge).slice(0, 3).map((c) => ({ market_code: candidateCode(c as never), odds: c.odds, p_final: c.pFinal, edge: c.edge }));
  return { codes: info.codes, labels: info.labels, spCorner: info.spCorner,
    payload: { corner_mu: i.extra.corners, lines: i.extra.lines.length, top, missing: t.missing, card_mu: i.extra.cards ?? null, note: "ung vien goc/the duoc xet cho Tang 1/2 va xien; tat toan khi co so lieu GD4a" } };
}
