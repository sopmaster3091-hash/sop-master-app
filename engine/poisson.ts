// Poisson va cac thi truong tu ma tran ti so. Ham thuan, khong goi mang.

export type Matrix = number[][]; // matrix[h][a] = P(nha ghi h, khach ghi a)

export function poissonPmf(k: number, lambda: number): number {
  if (lambda < 0) throw new Error("lambda am");
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}

export function scoreMatrix(lambdaHome: number, lambdaAway: number, maxGoals = 10): Matrix {
  const m: Matrix = [];
  let total = 0;
  for (let h = 0; h <= maxGoals; h++) {
    m[h] = [];
    for (let a = 0; a <= maxGoals; a++) {
      const p = poissonPmf(h, lambdaHome) * poissonPmf(a, lambdaAway);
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
