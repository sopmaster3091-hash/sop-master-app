// Backtest CT7: vang chu luc theo vi tri / theo phan dong gop (xG, xA, phong ngu) thi doi yeu di bao nhieu.
// Chi dung du lieu TRUOC tran de lap ky vong va xac dinh chu luc. Phan tu chinh he so o learnCoefs.ts.
import { matchRows } from "../providers/fotmobPlayers.ts";
import { fatigueUnits, K_COMP, lfi } from "../../engine/lfi.ts";
import { canonPlayerId } from "../providers/playerKey.ts";

export interface P { id: string; min: number; start: boolean; role: string | null; xg: number; xa: number; def: number }
export interface M { id: string; date: string; teams: [string, string]; players: [P[], P[]]; squad?: [string[], string[]] }

const STATS: Record<string, RegExp> = {
  xg: /^expected goals \(xg\)$/i, xa: /^expected assists \(xa\)$/i,
  tackles: /^(tackles|tackles won|successful tackles)$/i, interceptions: /^interceptions$/i, clearances: /^clearances$/i,
};

/** Doc 1 trang tran. seen = dem chi so doc duoc, keys = moi ten chi so gap phai (de bao khi FotMob doi ten). */
export function parseMatch(props: any, id: string, date: string, teams: [string, string], seen: Record<string, number>, keys: Set<string>): M | null {
  const rows = matchRows(props);
  if (!rows.length) return null;
  const byId = new Map<string, Record<string, number>>();
  for (const side of ["homeTeam", "awayTeam"]) {
    const t = props?.content?.lineup?.[side];
    for (const p of [...(t?.starters ?? []), ...(t?.subs ?? [])]) {
      const s: Record<string, number> = {};
      for (const g of props?.content?.playerStats?.[p.id]?.stats ?? [])
        for (const [k, v] of Object.entries<any>(g?.stats ?? {})) {
          keys.add(k);
          const name = Object.keys(STATS).find((n) => STATS[n].test(k));
          if (name && typeof v?.stat?.value === "number") { s[name] = v.stat.value; seen[name] = (seen[name] ?? 0) + 1; }
        }
      byId.set(`${side}|af:${canonPlayerId(p.name, p.shirtNumber)}`, s);
    }
  }
  const players: [P[], P[]] = [[], []];
  for (const r of rows) {
    const s = byId.get(`${r.side}Team|${r.player_id}`) ?? {};
    players[r.side === "home" ? 0 : 1].push({ id: r.player_id, min: r.minutes_played, start: r.is_starter, role: r.role,
      xg: s.xg ?? 0, xa: s.xa ?? 0, def: (s.tackles ?? 0) + (s.interceptions ?? 0) + (s.clearances ?? 0) });
  }
  const squad = (["homeTeam", "awayTeam"] as const).map((side) => {
    const t = props?.content?.lineup?.[side];
    return [...(t?.starters ?? []), ...(t?.subs ?? [])].map((p: any) => `af:${canonPlayerId(p.name, p.shirtNumber)}`);
  }) as [string[], string[]];
  return { id, date, teams, players, squad };
}

function invert(a: number[][]): number[][] | null {
  const n = a.length, m = a.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    const d = m[c][c]; m[c] = m[c].map((v) => v / d);
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r][c]; m[r] = m[r].map((v, j) => v - f * m[c][j]); }
  }
  return m.map((r) => r.slice(n));
}

/** Hoi quy tuyen tinh co he so chan; sai so chuan gom cum theo tran (hai doi cung tran khong doc lap). */
export function ols(x: number[][], y: number[], cluster: string[]): { beta: number[]; se: number[] } | null {
  const X = x.map((r) => [1, ...r]), k = X[0]?.length ?? 0;
  if (X.length <= k) return null;
  const xtx = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
  const inv = invert(xtx);
  if (!inv) return null;
  const xty = Array.from({ length: k }, (_, i) => X.reduce((s, r, n) => s + r[i] * y[n], 0));
  const beta = inv.map((r) => r.reduce((s, v, j) => s + v * xty[j], 0));
  const scores = new Map<string, number[]>();
  X.forEach((r, n) => {
    const e = y[n] - r.reduce((s, v, j) => s + v * beta[j], 0);
    const g = scores.get(cluster[n]) ?? Array(k).fill(0);
    r.forEach((v, j) => { g[j] += v * e; });
    scores.set(cluster[n], g);
  });
  const meat = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => [...scores.values()].reduce((s, g) => s + g[i] * g[j], 0)));
  const mul = (a: number[][], b: number[][]) => a.map((r) => b[0].map((_, j) => r.reduce((s, v, t) => s + v * b[t][j], 0)));
  const V = mul(mul(inv, meat), inv);
  return { beta: beta.slice(1), se: V.slice(1).map((r, i) => Math.sqrt(Math.max(0, r[i + 1]))) };
}

export const ROLES = ["GK", "CB", "FB", "CM", "W", "ST"] as const;
export const PARTS = ["xG", "xA", "Phong ngu"] as const;
export interface Row { match: string; att: number; dfn: number; byRole: number[]; byPart: number[]; date: string; tired: number; lfi: number | null }

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const teamXg = (ps: P[]) => ps.reduce((s, p) => s + p.xg, 0);

/** Chu luc = da chinh >= 3/5 tran gan nhat (toi da 11); vang = khong co ten trong danh sach (giong squad.ts). */
export function buildRows(matches: M[]): Row[] {
  const hist = new Map<string, { date: string; gf: number; ga: number; ps: P[] }[]>();
  const rows: Row[] = [];
  let total = 0, count = 0;
  const sorted = [...matches].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const days = [...new Set(sorted.map((m) => m.date.slice(0, 10)))];
  for (const day of days) {
    const today = sorted.filter((m) => m.date.slice(0, 10) === day);
    const mu = count ? total / count : 0;
    for (const m of today) for (const s of [0, 1] as const) {
      const h = hist.get(m.teams[s]) ?? [], o = hist.get(m.teams[1 - s]) ?? [];
      if (h.length < 6 || o.length < 6 || !mu) continue;
      const expFor = Math.max(0.3, mean(h.map((g) => g.gf)) + mean(o.map((g) => g.ga)) - mu);
      const expAg = Math.max(0.3, mean(o.map((g) => g.gf)) + mean(h.map((g) => g.ga)) - mu);
      const last = h.slice(-5), playing = new Set(m.squad?.[s] ?? m.players[s].map((p) => p.id));
      const starts = (id: string) => last.filter((g) => g.ps.some((p) => p.id === id && p.start)).length;
      const ids = [...new Set(last.flatMap((g) => g.ps.filter((p) => p.start).map((p) => p.id)))].filter((id) => starts(id) >= 3).sort((a, b) => starts(b) - starts(a)).slice(0, 11);
      const sum = (ps: P[]) => [ps.reduce((a, p) => a + p.xg, 0), ps.reduce((a, p) => a + p.xa, 0), ps.reduce((a, p) => a + p.def, 0)];
      const teamAvg = sum(last.flatMap((g) => g.ps)).map((v) => v / last.length);
      const byRole = ROLES.map(() => 0), byPart = [0, 0, 0];
      for (const id of ids) {
        const apps = last.flatMap((g) => g.ps.filter((p) => p.id === id));
        if (playing.has(id)) continue;
        const roles = apps.map((p) => p.role).filter((r): r is string => !!r);
        const role = roles.sort((a, b) => roles.filter((r) => r === b).length - roles.filter((r) => r === a).length)[0];
        const i = ROLES.indexOf(role as (typeof ROLES)[number]);
        if (i >= 0) byRole[i]++;
        const minutes = apps.reduce((a, p) => a + p.min, 0);
        sum(apps).forEach((v, j) => { if (teamAvg[j] > 0 && minutes > 0) byPart[j] += (v / minutes) * 90 / teamAvg[j]; });
      }
      const xi = (t: string, p: P) => (hist.get(t) ?? []).map((g) => ({ daysAgo: Math.floor((Date.parse(m.date) - Date.parse(g.date)) / 86400000), minutes: g.ps.find((q) => q.id === p.id)?.min ?? 0, kind: "domestic_league" as const }));
      const load = (side: 0 | 1) => m.players[side].filter((p) => p.start).map((p) => {
        const all = xi(m.teams[side], p), sum = (d: number) => all.filter((e) => e.daysAgo < d).reduce((a, e) => a + e.minutes * K_COMP.domestic_league, 0);
        return { units: fatigueUnits(sum(7), sum(14)), input: { entries: all.filter((e) => e.daysAgo < 14), travel: "none" as const, minutes45d: all.filter((e) => e.daysAgo < 45).reduce((a, e) => a + e.minutes, 0) } };
      });
      const own = load(s), opp = load((1 - s) as 0 | 1);
      const tired = own.length && opp.length ? mean(own.map((x) => x.units)) - mean(opp.map((x) => x.units)) : 0;
      rows.push({ date: m.date, tired, lfi: own.length ? lfi(own.map((x) => x.input)) : null, match: m.id, att: teamXg(m.players[s]) / expFor - 1, dfn: teamXg(m.players[1 - s]) / expAg - 1, byRole, byPart });
    }
    for (const m of today) for (const s of [0, 1] as const) {
      const gf = teamXg(m.players[s]);
      hist.set(m.teams[s], [...(hist.get(m.teams[s]) ?? []), { date: m.date, gf, ga: teamXg(m.players[1 - s]), ps: m.players[s] }]);
      total += gf; count++;
    }
  }
  return rows;
}

const pct = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
export const MIN_ABSENCES = 50;

export function report(rows: Row[]): string {
  const out = [`Mau: ${rows.length} luot doi tu ${new Set(rows.map((r) => r.match)).size} tran.`, ""];
  if (rows.length < 100) return out.concat("CHUA DU DU LIEU (can it nhat 100 luot doi). Giu muc hien tai.").join("\n");
  const table = (title: string, names: readonly string[], unit: string, xs: number[][], seen: number[]) => {
    for (const [label, y, bad] of [["xG TAO RA (am = yeu di)", rows.map((r) => r.att), -1], ["xG PHAI NHAN (duong = yeu di)", rows.map((r) => r.dfn), 1]] as const) {
      const used = names.map((_, i) => i).filter((i) => seen[i] > 0);   // cot khong ai vang thi bo, neu khong ma tran suy bien
      const fit = used.length ? ols(xs.map((r) => used.map((i) => r[i])), [...y], rows.map((r) => r.match)) : null;
      out.push(`${title} - ${label}, ${unit}`);
      if (!fit) { out.push("  khong uoc luong duoc (mot nhom khong co du lieu)", ""); continue; }
      names.forEach((n, i) => {
        const j = used.indexOf(i);
        if (j < 0) { out.push(`  ${n}: khong co ai vang`); return; }
        const b = fit.beta[j], lo = b - 1.96 * fit.se[j], hi = b + 1.96 * fit.se[j];
        const clear = seen[i] >= MIN_ABSENCES && (bad < 0 ? hi < 0 : lo > 0);
        out.push(`  ${n}: ${pct(b)} (95%: ${pct(lo)} den ${pct(hi)}), ${seen[i]} lan vang${clear ? "  <== RO RANG" : ""}`);
      });
      out.push("");
    }
  };
  table("THEO VI TRI", ROLES, "moi chu luc vang", rows.map((r) => r.byRole), ROLES.map((_, i) => rows.reduce((s, r) => s + r.byRole[i], 0)));
  table("THEO DONG GOP", PARTS, "khi vang 100% phan dong gop cua doi", rows.map((r) => r.byPart), PARTS.map((_, i) => rows.filter((r) => r.byPart[i] > 0).length));
  out.push("MET MOI (chi bao cao, chua tu chinh; chi tinh phut cac tran trong giai da cao, thieu cup va doi tuyen)");
  const f = ols(rows.map((r) => [r.tired]), rows.map((r) => r.att), rows.map((r) => r.match));
  const g = ols(rows.map((r) => [r.tired]), rows.map((r) => r.dfn), rows.map((r) => r.match));
  for (const [name, fit] of [["xG tao ra", f], ["xG phai nhan", g]] as const)
    if (fit) out.push(`  Met hon doi thu 1 tran/tuan, ${name}: ${pct(fit.beta[0])} (95%: ${pct(fit.beta[0] - 1.96 * fit.se[0])} den ${pct(fit.beta[0] + 1.96 * fit.se[0])})`);
  const hot = rows.filter((r) => r.lfi !== null && r.lfi > 0.75), rest = rows.filter((r) => r.lfi !== null && r.lfi <= 0.75);
  if (hot.length && rest.length) out.push(`  E-07 (LFI > 0.75): ${hot.length} luot. So voi doi khac: xG tao ra ${pct(mean(hot.map((r) => r.att)) - mean(rest.map((r) => r.att)))}, xG phai nhan ${pct(mean(hot.map((r) => r.dfn)) - mean(rest.map((r) => r.dfn)))}`);
  else out.push("  E-07: chua co luot nao de so sanh");
  return out.join("\n");
}
