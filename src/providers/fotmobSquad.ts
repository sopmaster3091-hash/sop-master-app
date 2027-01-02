// Doc trang doi (danh sach cau thu, chuyen nhuong) va trang cau thu (moi tran gan day) cua FotMob.
// Cau truc doi chieu voi trang that ngay 02/01/2027.
export interface SquadMember { fm_id: number; name: string; shirt: number | null; nationalTeamId: number | null }
export interface Transfer { fm_id: number; name: string; dir: "in" | "out"; date: string; other: string; otherFmId: number | null; onLoan: boolean; position: "GK" | "DF" | "MF" | "FW" }
export interface PlayerMatch { fm_match_id: number; date: string; minutes: number; teamId: number; teamName: string; leagueId: number; leagueName: string }

const groupOf = (l: string): Transfer["position"] => (l === "GK" ? "GK" : /B$/.test(l) ? "DF" : /M$/.test(l) ? "MF" : /W$|ST|CF/.test(l) ? "FW" : "MF");

export function teamPage(props: any, teamId: number | string): { squad: SquadMember[]; transfers: Transfer[] } | null {
  const t = props?.fallback?.[`team-${teamId}`];
  if (!Array.isArray(t?.squad?.squad)) return null;
  const squad = t.squad.squad.filter((g: any) => g.title !== "coach").flatMap((g: any) => g.members ?? [])
    .map((m: any) => ({ fm_id: m.id, name: String(m.name), shirt: m.shirtNumber ?? null, nationalTeamId: m.nationalTeamId ?? null }));
  const list = (key: string, dir: "in" | "out"): Transfer[] => (t.transfers?.data?.[key] ?? []).flatMap((x: any) => {
    const date = String(x.fromDate ?? x.transferDate ?? "").slice(0, 10);
    if (!date || x.contractExtension) return [];
    return [{ fm_id: x.playerId, name: String(x.name), dir, date, other: String(dir === "in" ? x.fromClub : x.toClub),
      otherFmId: (dir === "in" ? x.fromClubId : x.toClubId) ?? null, onLoan: !!x.onLoan, position: groupOf(String(x.position?.label ?? "")) }];
  });
  return { squad, transfers: [...list("Players in", "in"), ...list("Players out", "out")] };
}

export function playerMatches(props: any): PlayerMatch[] | null {
  const m = props?.data?.recentMatches;
  if (!Array.isArray(m)) return null;
  return m.filter((x: any) => x.minutesPlayed > 0 && x.matchDate?.utcTime).map((x: any) => ({ fm_match_id: x.id, date: String(x.matchDate.utcTime).slice(0, 10),
    minutes: x.minutesPlayed, teamId: x.teamId, teamName: String(x.teamName), leagueId: x.leagueId, leagueName: String(x.leagueName) }));
}
