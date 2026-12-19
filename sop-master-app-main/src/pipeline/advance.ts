// Cup loai truc tiep: xac dinh CLB di tiep. Tat toan keo van theo ti so 90 phut; day chi la bien "ai di tiep".
import type { FixtureRow } from "../repo.ts";

const LEG_GAP_MS = 21 * 86400_000;

/** undefined = khong ap dung (league phase / tran thuong, hoac luot di cua cap hai luot); null = chua xac dinh (luan luu ma khong co ti so); string = CLB di tiep.
 *  Cap hai luot: tinh tong ban thang hai luot (luot ve tinh them hiep phu), bang nhau moi xet luan luu o luot ve. */
export function advancedClubOf(f: FixtureRow, all: FixtureRow[]): string | null | undefined {
  if (f.status !== "FT" || !f.home_club_id || !f.away_club_id) return undefined;
  const t = new Date(f.kickoff_utc).getTime();
  const prior = all.find((p) => p !== f && p.status === "FT" && p.home_club_id === f.away_club_id && p.away_club_id === f.home_club_id
    && t - new Date(p.kickoff_utc).getTime() > 0 && t - new Date(p.kickoff_utc).getTime() <= LEG_GAP_MS);
  if (!prior && !f.decided_in) return undefined;
  const fh = f.et_goals_home ?? f.goals_home, fa = f.et_goals_away ?? f.goals_away;
  if (fh == null || fa == null) return null;
  let th = fh, ta = fa;
  if (prior) {
    if (prior.goals_home == null || prior.goals_away == null) return null;
    th += prior.goals_away; ta += prior.goals_home;     // doi nha o luot ve da la doi khach o luot di
  }
  if (th !== ta) return th > ta ? f.home_club_id : f.away_club_id;
  if (f.decided_in === "PEN" && f.pen_goals_home != null && f.pen_goals_away != null && f.pen_goals_home !== f.pen_goals_away)
    return f.pen_goals_home > f.pen_goals_away ? f.home_club_id : f.away_club_id;
  return null;
}
