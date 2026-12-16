// Quyet dinh viec nao den gio. Ham thuan, de kiem thu.
export type Job = { kind: "baseline"; leagueIndex: number } | { kind: "results" } | { kind: "dispatch" };
export const CRON_MINUTE = "* * * * *";
export const BASELINE_HOUR_UTC = 23;         // 23:00 UTC = 06:00 GMT+7

/**
 * Mot Cron Trigger moi phut. Goi Free chi co 10 ms CPU moi luot, nen GD1 chay MOI LUOT MOT GIAI (8 giai):
 * phut 23:00 la giai thu 0, ..., 23:07 la giai thu 7. GD4a chay phut chia het cho 15.
 */
export function dueJobs(cron: string, now: Date, leagueCount = 8): Job[] {
  if (cron !== CRON_MINUTE) return [];
  const jobs: Job[] = [];
  const h = now.getUTCHours(), m = now.getUTCMinutes();
  if (h === BASELINE_HOUR_UTC && m < leagueCount) jobs.push({ kind: "baseline", leagueIndex: m });
  if (m % 15 === 0 && !(h === BASELINE_HOUR_UTC && m < leagueCount)) jobs.push({ kind: "results" });
  // Gọi GitHub chạy GĐ2/GĐ3 khi có trận trong cửa sổ quét. Phút chia 5 dư 2: không trùng phút GD1 và GD4a.
  if (m % 5 === 2 && !(h === BASELINE_HOUR_UTC && m < leagueCount)) jobs.push({ kind: "dispatch" });
  return jobs;
}

// Moc quet GD2 va GD3 (chua co trinh xu ly o buoc 3a, chi tinh gio de dung o buoc 3b).
export const STAGE_OFFSETS_MIN = { G2A: 180, G2B: 120, G3A: 60, G3B: 30, G3C: 15 } as const;
export type DueStage = keyof typeof STAGE_OFFSETS_MIN;

export function dueStages(kickoff: Date, now: Date, toleranceMs = 90_000): DueStage[] {
  const minutesToKickoff = (kickoff.getTime() - now.getTime()) / 60000;
  return (Object.entries(STAGE_OFFSETS_MIN) as [DueStage, number][])
    .filter(([, off]) => Math.abs(minutesToKickoff - off) * 60000 <= toleranceMs)
    .map(([s]) => s);
}
