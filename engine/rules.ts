// Ham kiem tra ma loi E. Moi ham tra ve null neu dat, hoac { code, label }.
import { CCRI_THRESHOLD } from "./ccri.ts";
import { LFI_E07 } from "./lfi.ts";
import { RQI_E09 } from "./rqi.ts";

export interface RuleHit { code: string; label: string }
const hit = (code: string, label: string): RuleHit => ({ code, label });

export const TOP8 = ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "C1", "C2", "C3"] as const;

export const rule_checkLineupVerified = (verified: boolean): RuleHit | null =>
  verified ? null : hit("E-02", "[CANH BAO: CHUA CO DOI HINH - KHONG CO DU DOAN CUOC]");

/** Vang tu 2 tru cot (GK, CB, CM, ST) tro len. */
export const rule_checkCoreAxis = (absent: { gk: boolean; cb: boolean; cm: boolean; st: boolean }): RuleHit | null =>
  [absent.gk, absent.cb, absent.cm, absent.st].filter(Boolean).length >= 2
    ? hit("E-03", "[CANH BAO GAY TRUC DOC]")
    : null;

export const rule_checkStakeTiers = (t: { t1: number; t2: number; t3: number; t4: number }, maxPerMatch = 100): RuleHit | null =>
  t.t1 + t.t2 + t.t3 + t.t4 > maxPerMatch + 1e-9 ? hit("E-05", "Vuot 100 Coin moi tran") : null;

export const rule_checkLfi = (value: number): RuleHit | null =>
  value > LFI_E07 ? hit("E-07", "LFI cao: giam 15% xG hiep 2, ha 1 tang von") : null;

export const rule_checkCcri = (value: number): RuleHit | null =>
  value >= CCRI_THRESHOLD ? hit("E-08", "[CANH BAO KEO THE VALUE]") : null;

export const rule_checkRqi = (pct: number): RuleHit | null =>
  pct < RQI_E09 ? hit("E-09", "[CANH BAO DA TRAI SO TRUONG]") : null;

/** Chenh lech tinh va live: khong tu chon ben dung, cho duyet. */
export const rule_checkStaticVsLive = (staticValue: string, liveValue: string): RuleHit | null =>
  staticValue.trim().toLowerCase() === liveValue.trim().toLowerCase()
    ? null
    : hit("E-10", "[LECH DU LIEU TINH VS LIVE]");

/** JSON phai la mang goc, chi so la so thuan (khong co chuoi '43.2%'). */
export function rule_checkJsonContract(payload: unknown, numericFields: string[]): RuleHit | null {
  if (!Array.isArray(payload)) return hit("E-11", "JSON phai la mang goc [ ... ]");
  for (const row of payload as Record<string, unknown>[])
    for (const f of numericFields)
      if (f in row && typeof row[f] !== "number") return hit("E-11", `Truong ${f} phai la so thuan`);
  return null;
}

/** So lieu khong co nguon (hash, mau, thieu) thi gan nhan, khong tinh. */
export const rule_checkDataProvenance = (source: string | null | undefined): RuleHit | null =>
  source && source.trim() !== "" && !/^(mock|hash|sample|md5)/i.test(source)
    ? null
    : hit("E-13", "[THIEU DU LIEU - CAN BO SUNG THU CONG]");

export const rule_checkLeagueScope = (leagueCode: string): RuleHit | null =>
  (TOP8 as readonly string[]).includes(leagueCode) ? null : hit("E-14", "Giai ngoai Top 8");

export const rule_checkTimezone = (isoWithOffset: string): RuleHit | null =>
  /(Z|[+-]00:?00)$/.test(isoWithOffset) ? null : hit("E-15", "Gio khong o UTC");

export const rule_checkCalibrationRedline = (lastTwoRootCauses: string[]): RuleHit | null =>
  lastTwoRootCauses.length >= 2 && lastTwoRootCauses.slice(-2).every((c) => c === "L-02")
    ? hit("E-17", "[VACH DO HIEU CHINH]: dung he thong, backtest 100 tran")
    : null;
