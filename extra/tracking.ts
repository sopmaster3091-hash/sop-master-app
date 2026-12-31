// GD2 (goc + the): luu gia theo 2 moc T3H/T2H, tinh Edge so voi ky vong GD1, tin hieu bien dong. Ham thuan; viec ghi DB di qua snapshotRows.
import { devigProportional } from "../engine/devig.ts";
import { DEFAULT_MODEL_WEIGHT } from "../engine/devig.ts";
import { extraCandidates } from "./cornersCards.ts";
import type { ExtraCandidate, ExtraMarketInput } from "./cornersCards.ts";
import type { ExtraLine, Kind } from "./extraOdds.ts";

export type ExtraStage = "G1" | "T3H" | "T2H" | "T1H" | "T30M" | "CLOSING";
export interface ExtraSnapshotRow { match_id: string; stage: ExtraStage; captured_at: string; kind: Kind; market: "AH" | "OU"; line: number; price_a: number; price_b: number; bookmaker: string }

/** Dong de upsert vao extra_odds_snapshots (unique: match_id, stage, kind, market, line, bookmaker). */
export function snapshotRows(matchId: string, stage: ExtraStage, lines: ExtraLine[], capturedAt: Date): ExtraSnapshotRow[] {
  return lines.map((l) => ({ match_id: matchId, stage, captured_at: capturedAt.toISOString(), kind: l.kind, market: l.market, line: l.line, price_a: l.a, price_b: l.b, bookmaker: l.bookmaker }));
}
export const linesFromSnapshots = (rows: ExtraSnapshotRow[]): ExtraLine[] =>
  rows.map((r) => ({ kind: r.kind, market: r.market, line: r.line, a: r.price_a, b: r.price_b, bookmaker: r.bookmaker }));

/** Dong chinh = dong hai cua can bang nhat (chenh xac suat de-vig nho nhat). */
export function mainLine(lines: ExtraLine[]): ExtraLine | null {
  let best: ExtraLine | null = null, bd = Infinity;
  for (const l of lines) { const [pa, pb] = devigProportional([l.a, l.b]); const d = Math.abs(pa - pb); if (d < bd) { bd = d; best = l; } }
  return best;
}

export interface ExtraMove { kind: Kind; market: "AH" | "OU"; lineFrom: number; lineTo: number; towards: "HOME" | "AWAY" | "OVER" | "UNDER" | null }
export const PRICE_MOVE_MIN = 0.01;   // chenh xac suat de-vig cua cua a tu 1 diem % tro len moi tinh la dich chuyen khi dong khong doi
/** So sanh dong chinh hai moc. Dong doi: Tai/Xiu tang -> huong Tai; chap nha sau hon (am hon) -> huong Nha. Dong giu nguyen: gia cua nao ngan di thi huong ve cua do. */
export function extraMovement(prev: ExtraLine[], cur: ExtraLine[]): ExtraMove[] {
  const out: ExtraMove[] = [];
  for (const kind of ["CORNER", "CARD"] as const) for (const market of ["AH", "OU"] as const) {
    const p = mainLine(prev.filter((l) => l.kind === kind && l.market === market)), c = mainLine(cur.filter((l) => l.kind === kind && l.market === market));
    if (!p || !c) continue;
    let towards: ExtraMove["towards"] = null;
    if (c.line !== p.line) towards = market === "OU" ? (c.line > p.line ? "OVER" : "UNDER") : (c.line < p.line ? "HOME" : "AWAY");
    else {
      const [pa] = devigProportional([p.a, p.b]), [ca] = devigProportional([c.a, c.b]);
      if (ca - pa >= PRICE_MOVE_MIN) towards = market === "OU" ? "OVER" : "HOME";
      else if (pa - ca >= PRICE_MOVE_MIN) towards = market === "OU" ? "UNDER" : "AWAY";
    }
    out.push({ kind, market, lineFrom: p.line, lineTo: c.line, towards });
  }
  return out;
}

export interface MuPair { home: number; away: number }
/** Chi xet cac dong gan dong chinh: |dong - dong chinh| <= maxLineGap. Dong xa dong chinh (vd Tai the 2 gia 1.04/6.80 khi dong chinh la 4) co gia lech nang,
 *  bo bien theo ty le se meo va ky vong dem de sai o duoi, nen khong dua vao ung vien. Mac dinh 1; Infinity = xet moi dong. */
export const MAX_LINE_GAP = 1;

/** Ung vien tu cac dong gia (bac thang dong trong khoang gan dong chinh). Moi dong cho 2 ung vien (2 cua). */
export function candidatesFromLines(mu: { corners?: MuPair | null; cards?: MuPair | null }, lines: ExtraLine[], w?: number, shrink = 0, maxLineGap = MAX_LINE_GAP): ExtraCandidate[] {
  const out: ExtraCandidate[] = [];
  for (const kind of ["CORNER", "CARD"] as const) {
    const m = kind === "CORNER" ? mu.corners : mu.cards;
    if (!m) continue;
    for (const market of ["AH", "OU"] as const) {
      const group = lines.filter((x) => x.kind === kind && x.market === market);
      const main = mainLine(group);
      if (!main) continue;
      for (const l of group) {
        if (Math.abs(l.line - main.line) > maxLineGap + 1e-9) continue;
        const inp: ExtraMarketInput = { mu: m, ...(market === "AH" ? { ah: { line: l.line, home: l.a, away: l.b } } : { ou: { line: l.line, over: l.a, under: l.b } }) };
        out.push(...extraCandidates(kind, inp, w ?? DEFAULT_MODEL_WEIGHT, shrink));
      }
    }
  }
  return out;
}

export interface ExtraTrackingResult { candidates: ExtraCandidate[]; movement: ExtraMove[]; missing: string[] }
export function evaluateExtraTracking(i: { mu: { corners?: MuPair | null; cards?: MuPair | null }; cur: ExtraLine[]; prev?: ExtraLine[]; weight?: number; shrink?: number; maxLineGap?: number }): ExtraTrackingResult {
  const missing: string[] = [];
  for (const kind of ["CORNER", "CARD"] as const) {
    const hasMu = !!(kind === "CORNER" ? i.mu.corners : i.mu.cards), hasLines = i.cur.some((l) => l.kind === kind);
    const name = kind === "CORNER" ? "goc" : "the";
    if (hasLines && !hasMu) missing.push(`co gia ${name} nhung thieu ky vong GD1`);
    if (hasMu && !hasLines) missing.push(`thieu gia ${name}`);
  }
  return { candidates: candidatesFromLines(i.mu, i.cur, i.weight, i.shrink, i.maxLineGap), movement: i.prev ? extraMovement(i.prev, i.cur) : [], missing };
}
