// Poisson va cac thi truong tu ma tran ti so. Ham thuan, khong goi mang.

export type Matrix = number[][]; // matrix[h][a] = P(nha ghi h, khach ghi a)

export function poissonPmf(k: number, lambda: number): number {
  if (lambda < 0) throw new Error("lambda am");
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}

/** Dixon-Coles: he so rho cho cac ti so thap (0-0, 1-1, 1-0, 0-1). Gia tri pho bien trong tai lieu, CHUA kiem chung tren du lieu cua giai. rho = 0 la Poisson doc lap thuan.
 *  Day la NGUON DUY NHAT cua rho cho GD1 den GD3. Doi bang bien moi truong DC_RHO (applyDcRho o src/pipeline/rho.ts) sau khi chay `scripts/backtest-rho.ts`. */
export const DC_RHO_DEFAULT = -0.1;
export const DC_RHO_MIN = -0.3, DC_RHO_MAX = 0.1;
export let DC_RHO = DC_RHO_DEFAULT;
/** Doi rho cho ca tien trinh (live binding: moi noi import DC_RHO thay gia tri moi). Ngoai khoang [-0.3, 0.1] hoac khong phai so -> loi, khong am tham dung gia tri khac. */
export function setDcRho(v: number): number {
  if (!Number.isFinite(v) || v < DC_RHO_MIN || v > DC_RHO_MAX) throw new Error(`DC_RHO ngoai khoang [${DC_RHO_MIN}, ${DC_RHO_MAX}]: ${v}`);
  DC_RHO = v;
  return DC_RHO;
}

function dcTau(h: number, a: number, lh: number, la: number, rho: number): number {
  if (rho === 0 || h > 1 || a > 1) return 1;
  const t = h === 0 && a === 0 ? 1 - lh * la * rho
    : h === 0 && a === 1 ? 1 + lh * rho
    : h === 1 && a === 0 ? 1 + la * rho
    : 1 - rho;
  return Math.max(0, t);
}

export function scoreMatrix(lambdaHome: number, lambdaAway: number, maxGoals = 10, rho = 0): Matrix {
  const m: Matrix = [];
  let total = 0;
  for (let h = 0; h <= maxGoals; h++) {
    m[h] = [];
    for (let a = 0; a <= maxGoals; a++) {
      const p = poissonPmf(h, lambdaHome) * poissonPmf(a, lambdaAway) * dcTau(h, a, lambdaHome, lambdaAway, rho);
      m[h][a] = p;
      total += p;
    }
  }
  // chuan hoa phan bi cat o maxGoals
  for (let h = 0; h <= maxGoals; h++) for (let a = 0; a <= maxGoals; a++) m[h][a] /= total;
  return m;
}

export function outcome1x2(m: Matrix): { home: number; draw: number; away: number } {
  let home = 0, draw = 0, away = 0;
  for (let h = 0; h < m.length; h++)
    for (let a = 0; a < m[h].length; a++) {
      if (h > a) home += m[h][a];
      else if (h === a) draw += m[h][a];
      else away += m[h][a];
    }
  return { home, draw, away };
}

export interface Settle { win: number; push: number; lose: number }

// Moi dong nguyen (x.0) hoac nua (x.5): ket qua win/push/lose cua cua "Tai".
function overWholeOrHalf(m: Matrix, line: number): Settle {
  let win = 0, push = 0, lose = 0;
  for (let h = 0; h < m.length; h++)
    for (let a = 0; a < m[h].length; a++) {
      const goals = h + a;
      if (goals > line) win += m[h][a];
      else if (goals === line) push += m[h][a];
      else lose += m[h][a];
    }
  return { win, push, lose };
}

function splitQuarter(line: number): number[] {
  const frac = Math.abs(line * 4) % 4; // 1 hoac 3 nghia la dong 1/4
  if (frac === 1 || frac === 3) return [line - 0.25, line + 0.25];
  return [line];
}

function average(parts: Settle[]): Settle {
  const n = parts.length;
  return {
    win: parts.reduce((s, p) => s + p.win, 0) / n,
    push: parts.reduce((s, p) => s + p.push, 0) / n,
    lose: parts.reduce((s, p) => s + p.lose, 0) / n,
  };
}

/** Cua Tai (over) cua dong tong ban thang, ho tro dong 1/4 (2.25, 2.75...). */
export function asianTotalOver(m: Matrix, line: number): Settle {
  return average(splitQuarter(line).map((l) => overWholeOrHalf(m, l)));
}

function handicapHomeWholeOrHalf(m: Matrix, line: number): Settle {
  // line = so tran cho nha (am: nha chap). Nha thang neu (h - a + line) > 0.
  let win = 0, push = 0, lose = 0;
  for (let h = 0; h < m.length; h++)
    for (let a = 0; a < m[h].length; a++) {
      const d = h - a + line;
      if (d > 1e-9) win += m[h][a];
      else if (Math.abs(d) <= 1e-9) push += m[h][a];
      else lose += m[h][a];
    }
  return { win, push, lose };
}

/** Cua Nha cua keo chap chau A (line am = nha chap). Ho tro dong 1/4. */
export function asianHandicapHome(m: Matrix, line: number): Settle {
  return average(splitQuarter(line).map((l) => handicapHomeWholeOrHalf(m, l)));
}

/** Xac suat "thang quy doi": win + 0.5*push (dung de so voi xac suat nha cai da bo bien). */
export function winEquivalent(s: Settle): number {
  return s.win + 0.5 * s.push;
}
