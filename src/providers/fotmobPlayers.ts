// Doc trang tran FotMob: phut, diem, pham loi, loi dan den cu sut / ban thua, so do, danh sach vang mat.
import { canonPlayerId } from "./playerKey.ts";
import { withRoles } from "../pipeline/squad.ts";

export interface FmRow { side: "home" | "away"; player_id: string; player_name: string; minutes_played: number; is_starter: boolean; rating: number | null; fouls: number; errors_leading_to_shot: number; errors_leading_to_goal: number; pos: string | null; role: string | null }
export interface FmOut { side: "home" | "away"; player_id: string; player_name: string; type: string | null; expected_return: string | null }

const POS = ["G", "D", "M", "F"];
const SIDES = [["home", "homeTeam"], ["away", "awayTeam"]] as const;

export function matchRows(props: any): FmRow[] {
  const c = props?.content, out: FmRow[] = [];
  for (const [side, key] of SIDES) {
    const t = c?.lineup?.[key];
    if (!t) continue;
    const starters: any[] = t.starters ?? [];
    // horizontalLayout: x = hang, y = vi tri trong hang -> grid "hang:cot" cho withRoles.
    const xs = [...new Set(starters.map((p) => Number(p.horizontalLayout?.x).toFixed(2)))].sort();
    const gridOf = (p: any): string | null => {
      if (!p.horizontalLayout) return null;
      const x = Number(p.horizontalLayout.x).toFixed(2);
      const row = starters.filter((q) => Number(q.horizontalLayout?.x).toFixed(2) === x).sort((a, b) => a.horizontalLayout.y - b.horizontalLayout.y);
      return `${xs.indexOf(x) + 1}:${row.indexOf(p) + 1}`;
    };
    const line = (p: any) => ({ id: canonPlayerId(p.name, p.shirtNumber), name: String(p.name), pos: POS[p.usualPlayingPositionId] ?? null, grid: gridOf(p) });
    const roles = new Map(withRoles(starters.map(line)).map((p) => [p.id, p.role]));
    for (const [list, started] of [[starters, true], [t.subs ?? [], false]] as const)
      for (const p of list) {
        const stats = new Map<string, number>();
        for (const g of c?.playerStats?.[p.id]?.stats ?? [])
          for (const [k, v] of Object.entries<any>(g?.stats ?? {})) if (typeof v?.stat?.value === "number") stats.set(k, v.stat.value);
        const minutes = stats.get("Minutes played") ?? 0;
        if (minutes <= 0) continue;
        const id = canonPlayerId(p.name, p.shirtNumber), goal = stats.get("Errors led to goal") ?? 0;
        out.push({ side, player_id: `af:${id}`, player_name: String(p.name), minutes_played: minutes, is_starter: started, rating: stats.get("FotMob rating") ?? null,
          fouls: stats.get("Fouls committed") ?? 0, errors_leading_to_shot: Math.max(stats.get("Errors led to shot") ?? 0, goal), errors_leading_to_goal: goal,
          pos: POS[p.usualPlayingPositionId] ?? null, role: started ? roles.get(id) ?? null : null });
      }
  }
  return out;
}

export function matchUnavailable(props: any): FmOut[] {
  return SIDES.flatMap(([side, key]) => ((props?.content?.lineup?.[key]?.unavailable ?? []) as any[]).map((p) => ({
    side, player_id: `af:${canonPlayerId(p.name, p.shirtNumber)}`, player_name: String(p.name), type: p.unavailability?.type ?? null, expected_return: p.unavailability?.expectedReturn ?? null })));
}

export interface CoachLabel { side: "home" | "away"; label: "CUU_TRAN" | "THAY_TE"; sub_minute: number; diff_at_sub: number; diff_final: number; man_down: boolean }

/** Nhan ung bien HLV theo lan thay nguoi dau tien cua hiep 2. Chi gan nhan, khong tac dong mo hinh. */
export function coachLabels(props: any): CoachLabel[] {
  const events: any[] = props?.content?.matchFacts?.events?.events ?? [];
  const score = (props?.header?.teams ?? []).map((t: any) => t?.score);
  if (typeof score[0] !== "number" || typeof score[1] !== "number") return [];
  return (["home", "away"] as const).flatMap((side) => {
    const home = side === "home", sign = home ? 1 : -1;
    const s = events.filter((e) => e.type === "Substitution" && e.isHome === home && e.time >= 46).sort((a, b) => a.time - b.time)[0];
    if (!s) return [];
    const d0 = sign * (s.homeScore - s.awayScore), d1 = sign * (score[0] - score[1]);
    const reds = (own: boolean) => events.filter((e) => e.type === "Card" && (e.card === "Red" || e.card === "YellowRed") && e.time <= s.time && (e.isHome === home) === own).length;
    const down = reds(true) > reds(false);
    const label = (d0 < 0 || down) && d1 > d0 ? "CUU_TRAN" : d0 >= 0 && !down && d1 < d0 && d1 <= 0 ? "THAY_TE" : null;
    return label ? [{ side, label, sub_minute: s.time, diff_at_sub: d0, diff_final: d1, man_down: down }] : [];
  });
}
