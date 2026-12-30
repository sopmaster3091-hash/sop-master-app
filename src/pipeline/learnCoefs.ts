// Tu hoc he so vang nguoi: moi 100 tran kiem toan thi de xuat (chi ap dung khi chu duyet). Hoc tren tran cu, cham tren tran moi chua thay, chi de xuat khi du doan tot hon.
import { COEF_MAX, COEF_POSITIONS } from "../../engine/rqi.ts";
import type { AbsenceCoefs, CoefPosition } from "../../engine/rqi.ts";
import { ols, ROLES } from "./ct7.ts";
import type { Row } from "./ct7.ts";

export const HOLDOUT = 100;    // so tran moi nhat de cham
export const PRIOR = 200;      // so lan vang de so do nang bang he so dang dung
export const STEP = 0.01;      // moi lan doi toi da 1 diem %
export const MIN_TRAIN = 300;  // so luot doi toi thieu de hoc

export interface LearnResult { changed: boolean; coefs: AbsenceCoefs; lines: string[] }

export function learnCoefs(rows: Row[], current: AbsenceCoefs): LearnResult {
  const byMatch = [...new Map(rows.map((r) => [r.match, r.date])).entries()].sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
  const newest = byMatch.slice(-HOLDOUT), test = new Set(newest.map(([m]) => m)), start = Date.parse(newest[0]?.[1] ?? "");
  const train = rows.filter((r) => !test.has(r.match) && Date.parse(r.date) < start), held = rows.filter((r) => test.has(r.match));
  if (newest.length < HOLDOUT || train.length < MIN_TRAIN)
    return { changed: false, coefs: current, lines: [`Tu hoc: chua du du lieu (${train.length}/${MIN_TRAIN} luot doi cu de hoc), giu nguyen.`] };

  const next: AbsenceCoefs = { att: { ...current.att }, def: { ...current.def } };
  const lines: string[] = [];
  let changed = false;
  for (const [key, sign, label] of [["att", -1, "Tan cong"], ["def", 1, "Phong ngu"]] as const) {
    const y = (r: Row) => (key === "att" ? r.att : r.dfn);
    const seen = ROLES.map((_, i) => train.reduce((s, r) => s + r.byRole[i], 0));
    const used = ROLES.map((_, i) => i).filter((i) => seen[i] > 0);
    const fit = used.length ? ols(train.map((r) => used.map((i) => r.byRole[i])), train.map(y), train.map((r) => r.match)) : null;
    if (!fit) { lines.push(`${label}: khong uoc luong duoc, giu nguyen.`); continue; }
    const cand = { ...current[key] };
    used.forEach((i, j) => {
      const p = ROLES[i] as CoefPosition, w = seen[i] / (seen[i] + PRIOR);
      const blend = w * sign * fit.beta[j] + (1 - w) * current[key][p];
      const moved = current[key][p] + Math.max(-STEP, Math.min(STEP, blend - current[key][p]));
      cand[p] = Math.round(Math.max(0, Math.min(COEF_MAX, moved)) * 10000) / 10000;
    });
    // Sai so tren tran chua thay. Hang so nen duoc uoc luong tu tran cu, cach lam giong nhau cho ca hai bo.
    const mse = (c: Record<CoefPosition, number>) => {
      const eff = (r: Row) => sign * COEF_POSITIONS.reduce((s, p) => s + c[p] * r.byRole[ROLES.indexOf(p)], 0);
      const base = train.reduce((s, r) => s + y(r) - eff(r), 0) / train.length;
      return held.reduce((s, r) => s + (y(r) - base - eff(r)) ** 2, 0) / held.length;
    };
    const before = mse(current[key]), after = mse(cand), better = after < before - 1e-12;
    lines.push(`${label}: sai so ${before.toFixed(5)} -> ${after.toFixed(5)}: ${better ? "DOI" : "giu nguyen"}`);
    for (const p of COEF_POSITIONS) lines.push(`  ${p}: ${(current[key][p] * 100).toFixed(1)}% -> ${((better ? cand : current[key])[p] * 100).toFixed(1)}%`);
    if (better) { next[key] = cand; changed = true; }
  }
  return { changed, coefs: next, lines: [`TU HOC: cham tren ${HOLDOUT} tran moi nhat.`, ...lines] };
}
