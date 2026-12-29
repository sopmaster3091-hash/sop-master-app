// Nhat ky phut thi dau (player_minutes_log) tu chi tiet tran. Dung chung cho GD4a (ghi ngay sau FT) va GD4b (chay lai an toan: khoa chinh match_ref + player_id).
import type { FixtureDetail } from "../providers/types.ts";
import type { BaselineRow, LockinRow } from "../repo.ts";
import { clubIdsFromMatchId } from "./fixtureLocator.ts";
import { pkey } from "./squad.ts";

export const kindOf = (league: string): string => (league === "C1" || league === "C2" || league === "C3" ? "european_cup" : "domestic_league");

/** Cac dong player_minutes_log cua mot tran da ket thuc. Rong neu nguon chua co danh sach cau thu/phut. */
export function minuteRows(b: BaselineRow, det: FixtureDetail, lock: LockinRow | undefined, source: string): Record<string, unknown>[] {
  const cl = clubIdsFromMatchId(b.match_id, b.league_code);
  if (!cl) return [];
  const matchDate = new Date(b.kickoff_time_gmt7).toISOString().slice(0, 10);
  const roleOf = new Map<string, string>();
  for (const k of ["home_lineup_starters", "away_lineup_starters"] as const)
    for (const p of ((lock?.[k] as { id: string; role: string }[] | null) ?? [])) roleOf.set(pkey(p.id), p.role);
  return (det.players ?? []).filter((p) => p.minutes > 0).map((p) => ({
    match_ref: b.match_id, match_date: matchDate, club_id: p.teamName === det.homeName ? cl.home : cl.away, player_id: pkey(p.id), player_name: p.name,
    minutes_played: p.minutes, competition_kind: kindOf(b.league_code), is_starter: p.started, ...(p.rating === null ? {} : { rating: p.rating }), pos: p.position, role: roleOf.get(pkey(p.id)) ?? null,
    ...(p.fouls === null ? {} : { fouls: p.fouls }), yellow_cards: p.yellow, red_cards: p.red, source,
  }));
}
