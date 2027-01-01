import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSquad, isEuropeAway, withRoles } from "../src/pipeline/squad.ts";
import type { MinuteRow } from "../src/repo.ts";

const xi = withRoles(Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, pos: "M", grid: null })) as never);
const rows = (ref: string, date: string, kind: string): MinuteRow[] => xi.map((p) => ({ match_ref: ref, match_date: date, club_id: "arsenal", player_id: `af:${p.id}`, player_name: p.name, minutes_played: 90, competition_kind: kind, is_starter: true }) as unknown as MinuteRow);
const league = rows("20261129_EPL_arsenal_everton", "2026-11-29", "domestic_league");
const run = (euroRef: string, kickoff = "2026-12-06T15:00:00Z", europeAwayToday = false) =>
  analyzeSquad({ clubId: "arsenal", starters: xi, subs: [], log: [...league, ...rows(euroRef, "2026-12-03", "european_cup")], kickoff: new Date(kickoff), europeAwayToday });

test("di chuyen: vua da cup chau Au san khach thi LFI +5%, san nha thi khong", () => {
  const home = run("20261203_C1_arsenal_inter"), away = run("20261203_C1_inter_arsenal");
  assert.equal(home.travelled, 0);
  assert.equal(away.travelled, 11);
  assert.ok(Math.abs(away.lfi! / home.lfi! - 1.05) < 1e-9);
});

test("di chuyen: qua 4 ngay thi het; hom nay la khach o cup chau Au thi co, khong cong hai lan", () => {
  assert.equal(run("20261203_C1_inter_arsenal", "2026-12-08T15:00:00Z").travelled, 0);
  const today = run("20261203_C1_arsenal_inter", "2026-12-06T15:00:00Z", true), both = run("20261203_C1_inter_arsenal", "2026-12-06T15:00:00Z", true);
  assert.equal(today.travelled, 11);
  assert.equal(today.lfi, both.lfi);
});

test("isEuropeAway: chi nhan C1/C2/C3 va dung ve khach", () => {
  const r = (match_ref: string, competition_kind: string) => ({ match_ref, competition_kind }) as unknown as MinuteRow;
  assert.equal(isEuropeAway(r("20261203_C3_roma_arsenal", "european_cup"), "arsenal"), true);
  assert.equal(isEuropeAway(r("20261203_EPL_everton_arsenal", "domestic_league"), "arsenal"), false);
});

test("sieu cup Tay Ban Nha da o nuoc ngoai: ca hai doi deu tinh di chuyen", () => {
  const r = (match_ref: string) => ({ match_ref, competition_kind: "national_cup" }) as unknown as MinuteRow;
  assert.equal(isEuropeAway(r("20270202_ESPSC_barcelona_atletico-madrid"), "barcelona"), true);
  assert.equal(isEuropeAway(r("20270202_ESPSC_barcelona_atletico-madrid"), "atletico-madrid"), true);
  assert.equal(isEuropeAway(r("20270110_CDR_barcelona_betis"), "betis"), false);
});

test("keo goc: trang tong khong co thi lay tu trang giai", async () => {
  const { runSideMarkets } = await import("../src/pipeline/sideMarkets.ts");
  const { parseKqbdText } = await import("../extra/kqbdCorners.ts");
  const page = (t: string) => async () => ({ rows: parseKqbdText(t), fetchedChars: t.length });
  const saved: Record<string, unknown>[] = [], asked: string[] = [];
  const repo = { baselinesSince: async () => [{ match_id: "20270101_EPL_leeds-united_everton", league_code: "EPL", home_team: "Leeds United", away_team: "Everton", kickoff_time_gmt7: "2027-01-01T20:00:00Z" }], loadClubs: async () => [], loadAliases: async () => ({}) };
  const db = { snapshotsFor: async () => [], upsertExtraSnapshots: async () => {}, movementOf: async () => [], upsertSide: async (x: Record<string, unknown>) => { saved.push(x); } };
  const league = page(" 02/01 03:00 Leeds United Everton 0.5 Kèo góc Kèo góc Tài xỉu góc 2 0.89 0.93 9.5 0.961 u 0.892");
  await runSideMarkets({ repo: repo as never, db: db as never, now: new Date("2027-01-01T12:00:00Z"), fetchRows: page(" 02/01 03:00 Leeds United Everton 0.5"), fetchLeague: (url) => { asked.push(url); return league(); } });
  assert.deepEqual(asked, ["https://kqbd.mobi/keo-bong-da/ngoai-hang-anh"]);
  assert.equal(saved[0].corner_ou_line, 9.5);
  assert.equal(saved[0].corner_handicap_line, 2);
});
