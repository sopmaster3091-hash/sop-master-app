// Cao bu keo mo cua GD1: 1X2, chap, tai/xiu xet rieng. Loai da du thi giu nguyen.
import { openingColumns, type OpeningOdds } from "./openingOdds.ts";

export const ODDS_GROUPS = {
  "1X2": ["odds_1x2_home_opening", "odds_1x2_draw_opening", "odds_1x2_away_opening"],
  "chap": ["handicap_opening", "odds_home_opening", "odds_away_opening"],
  "tai/xiu": ["overunder_opening", "odds_over_opening", "odds_under_opening"],
} as const;
export type OddsGroup = keyof typeof ODDS_GROUPS;
export const ODDS_COLUMNS: string[] = Object.values(ODDS_GROUPS).flat();

type Row = Record<string, unknown>;
export const missingGroups = (row: Row): OddsGroup[] =>
  (Object.keys(ODDS_GROUPS) as OddsGroup[]).filter((g) => ODDS_GROUPS[g].some((c) => row[c] === null || row[c] === undefined));

/** Chi tra cot cua loai dang thieu VA lan cao nay co du 3 gia tri. {} = khong co gi de ghi. */
export function refillColumns(row: Row, o: OpeningOdds, nowIso: string): Row {
  const fresh = openingColumns(o, nowIso);
  const out: Row = {};
  for (const g of missingGroups(row)) {
    const cols = ODDS_GROUPS[g];
    if (cols.every((c) => fresh[c] !== null && fresh[c] !== undefined)) for (const c of cols) out[c] = fresh[c];
  }
  if (!Object.keys(out).length) return out;
  if (!row.odds_bookmaker_opening) out.odds_bookmaker_opening = fresh.odds_bookmaker_opening;
  if (!row.odds_opening_at) out.odds_opening_at = fresh.odds_opening_at;
  return out;
}
