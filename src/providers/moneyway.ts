// Nguon dong tien (moneyway) 1X2. Hop dong ma moi nguon phai tuan theo, de doi nguon (Arbworld, Betfair API, ...) khong dong vao phan con lai.
// CHUA co bo doc HTML cho trang nao: can mot file HTML mau that cua trang do (xem README_APP) roi moi viet, khong doan cau truc trang.
export interface MoneywayRow {
  home: string; away: string; league?: string;
  kickoff?: string;                    // ISO neu nguon co
  total: number;                       // tong tien khop theo don vi cua nguon
  home_pct: number; draw_pct: number; away_pct: number;   // 0..1
  source: string; raw?: unknown;
}
export interface MoneywayProvider { name: string; fetchRows(): Promise<MoneywayRow[]> }

/** Chuan hoa ty le ve 0..1: nguon hay tra 0..100. Khong cong len 100% (+-2 diem) thi bo dong do (khong doan). */
export function normalizePct(a: number, b: number, c: number): { home: number; draw: number; away: number } | null {
  const sum = a + b + c;
  if (![a, b, c].every(Number.isFinite) || sum <= 0) return null;
  const k = sum > 3 ? 100 : 1;               // phan tram (tong ~100) hay ty trong (tong ~1)
  if (Math.abs(sum / k - 1) > 0.02) return null;
  return { home: a / k, draw: b / k, away: c / k };
}
