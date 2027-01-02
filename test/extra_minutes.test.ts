import { test } from "node:test";
import assert from "node:assert/strict";
import { playerMatches, teamPage } from "../src/providers/fotmobSquad.ts";
import { kindOfExtra, nameKey } from "../src/pipeline/extraMinutes.ts";
import { analyzeSquad, withRoles } from "../src/pipeline/squad.ts";

test("trang cau thu: lay ca tran U21, bo tran khong ra san", () => {
  const m = playerMatches({ data: { recentMatches: [
    { id: 1, teamId: 950214, teamName: "Arsenal U21", leagueId: 9084, leagueName: "Premier League 2", minutesPlayed: 90, matchDate: { utcTime: "2026-11-08T14:00:00.000Z" } },
    { id: 2, teamId: 9825, teamName: "Arsenal", leagueId: 47, leagueName: "Premier League", minutesPlayed: 0, matchDate: { utcTime: "2026-12-20T16:30:00.000Z" } }] } })!;
  assert.equal(m.length, 1);
  assert.equal(kindOfExtra(m[0], 9825, 8491), "youth");
  assert.equal(kindOfExtra({ teamId: 8491, teamName: "England", leagueName: "World Cup Qualification UEFA" }, 9825, 8491), "intl_competitive");
  assert.equal(kindOfExtra({ teamId: 8491, teamName: "England", leagueName: "Friendlies" }, 9825, 8491), "intl_friendly");
});

test("trang doi: chuyen nhuong, bo gia han hop dong", () => {
  const t = teamPage({ fallback: { "team-1": { squad: { squad: [{ title: "coach", members: [{ id: 9, name: "HLV" }] }, { title: "keepers", members: [{ id: 5, name: "A B", shirtNumber: 1 }] }] },
    transfers: { data: { "Players out": [{ playerId: 7, name: "Gabriel Martinelli", fromDate: "2027-01-02T00:00:00Z", toClub: "X", toClubId: 2, position: { label: "LW" } }],
      "Contract extension": [{ playerId: 5, name: "A B", fromDate: "2027-01-02T00:00:00Z" }] } } } } }, 1)!;
  assert.deepEqual(t.squad.map((p) => p.fm_id), [5]);
  assert.deepEqual(t.transfers.map((x) => [x.name, x.dir, x.date, x.position]), [["Gabriel Martinelli", "out", "2027-01-02", "FW"]]);
  assert.equal(nameKey("Gabriel Martinelli"), nameKey("G. Martinelli"));
});

test("do met cong phut doi U, khong dem trung tran da co trong nhat ky", () => {
  const starters = withRoles(Array.from({ length: 11 }, (_, i) => ({ id: `p${i}:${i}`, name: `P ${i}`, pos: "M", grid: null })) as never);
  const row = (ref: string, date: string) => starters.map((p) => ({ match_ref: ref, match_date: date, club_id: "c", player_id: `af:${p.id}`, player_name: p.name, minutes_played: 90, competition_kind: "domestic_league" }));
  const log = [...row("a", "2026-12-27"), ...row("b", "2026-12-30")] as never;
  const run = (extra: unknown[]) => analyzeSquad({ clubId: "c", starters, subs: [], log, kickoff: new Date("2027-01-02T15:00:00Z"), extra: extra as never }).lfi!;
  const base = run([]);
  assert.equal(run([{ club_id: "c", player_id: "af:p0:0", match_date: "2026-12-30", minutes_played: 90, competition_kind: "youth" }]), base);
  assert.ok(run([{ club_id: "c", player_id: "af:p0:0", match_date: "2026-12-29", minutes_played: 90, competition_kind: "youth" }]) > base);
});

test("lockin: phut doi U khong trung khoa voi du lieu goc/the (loi 02/01/2027)", async () => {
  const src = (await import("node:fs")).readFileSync("src/pipeline/lockin.ts", "utf8");
  assert.match(src, /log, injuries, extraLog, departed, kickoff/);
  assert.equal(src.match(/extra: i\.extraLog/g)?.length, 2);
});
