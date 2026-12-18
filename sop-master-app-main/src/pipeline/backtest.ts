// Backtest 100 tran: do chat luong xac suat 1X2 cua GD1 (Poisson) so voi ket qua 90 phut thuc te.
// Xac suat GD1 duoc ghi truoc gio da (baseline_scans) nen khong ro ri du lieu. Chi do 1X2, chua phai moi thi truong.
//  - Brier da lop = trung binh cua tong (p_i - o_i)^2 tren 3 ket cuc (thap hon tot; doan deu 1/3 = 0.6667).
//  - Log-loss = trung binh cua -ln(p cua ket cuc thuc te) (doan deu = ln 3 = 1.0986).
import type { Repo } from "../repo.ts";

export const BACKTEST_N = 100;
export interface BacktestRow { matchId: string; p: [number, number, number]; outcome: 0 | 1 | 2 }   // 0 = chu nha thang, 1 = hoa, 2 = khach thang
export interface BacktestReport { n: number; enough: boolean; brier: number | null; logLoss: number | null; accuracy: number | null;
  baseline: { brier: number; logLoss: number }; skipped: number; note: string }

export const outcomeOf = (ft: string): 0 | 1 | 2 | null => {
  const m = /^(\d+)-(\d+)$/.exec(ft); if (!m) return null;
  const h = Number(m[1]), a = Number(m[2]); return h > a ? 0 : h === a ? 1 : 2;
};

export function scoreRows(rows: BacktestRow[], skipped = 0, target = BACKTEST_N): BacktestReport {
  const base = { brier: 2 / 3, logLoss: Math.log(3) };
  if (rows.length === 0) return { n: 0, enough: false, brier: null, logLoss: null, accuracy: null, baseline: base, skipped, note: "chua co tran nao du du lieu" };
  const EPS = 1e-6;   // tranh ln(0) khi mo hinh gan xac suat 0
  let brier = 0, ll = 0, hit = 0;
  for (const r of rows) {
    const sum = r.p[0] + r.p[1] + r.p[2];
    const p = r.p.map((x) => x / sum) as [number, number, number];
    brier += p.reduce((s, x, i) => s + (x - (i === r.outcome ? 1 : 0)) ** 2, 0);
    ll += -Math.log(Math.max(EPS, p[r.outcome]));
    if (p.indexOf(Math.max(...p)) === r.outcome) hit++;
  }
  const n = rows.length, enough = n >= target;
  return { n, enough, brier: brier / n, logLoss: ll / n, accuracy: hit / n, baseline: base, skipped,
    note: enough ? `tren ${n} tran gan nhat` : `MAU NHO: moi ${n}/${target} tran, chi tham khao` };
}

export async function runBacktest(repo: Repo, limit = BACKTEST_N): Promise<BacktestReport> {
  const audits = await repo.recentVerifiedAudits(limit);
  const bl = new Map((await repo.baselinesByIds(audits.map((a) => a.match_id))).map((b) => [b.match_id, b]));
  const rows: BacktestRow[] = []; let skipped = 0;
  for (const a of audits) {
    const b = bl.get(a.match_id), o = outcomeOf(String(a.ft_score_actual ?? ""));
    const p = b ? [Number(b.poisson_home_win_prob), Number(b.poisson_draw_prob), Number(b.poisson_away_win_prob)] : null;
    if (!b || o === null || !p || p.some((x) => !Number.isFinite(x)) || p.reduce((s, x) => s + x, 0) <= 0) { skipped++; continue; }
    rows.push({ matchId: a.match_id, p: p as [number, number, number], outcome: o });
  }
  return scoreRows(rows, skipped, limit);
}
