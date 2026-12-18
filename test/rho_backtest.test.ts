import { test } from "node:test";
import assert from "node:assert/strict";
import { DC_RHO, DC_RHO_DEFAULT, outcome1x2, scoreMatrix, setDcRho } from "../engine/index.ts";
import { applyDcRho } from "../src/pipeline/rho.ts";
import { backtestRho, parseResultsCsv, RHO_GRID } from "../src/pipeline/rhoBacktest.ts";
import type { ResultRow } from "../src/pipeline/rhoBacktest.ts";
import { buildLeagueModel, predictWithModel } from "../src/pipeline/strength.ts";

test("DC_RHO: mac dinh -0.1, doi duoc qua setDcRho va applyDcRho, tra lai mac dinh o cuoi", () => {
  try {
    assert.equal(DC_RHO, DC_RHO_DEFAULT);
    assert.equal(DC_RHO_DEFAULT, -0.1);
    assert.equal(applyDcRho({}), -0.1);                 // khong dat bien = giu mac dinh
    assert.equal(applyDcRho({ DC_RHO: "  " }), -0.1);   // chuoi rong = giu mac dinh
    assert.equal(applyDcRho({ DC_RHO: "-0,05" }), -0.05); // dau phay thap phan
    assert.equal(DC_RHO, -0.05);                          // live binding: noi import thay gia tri moi
  } finally { setDcRho(DC_RHO_DEFAULT); }
});

test("DC_RHO: gia tri sai thi bao loi, khong am tham dung gia tri khac", () => {
  try {
    assert.throws(() => applyDcRho({ DC_RHO: "abc" }));
    assert.throws(() => applyDcRho({ DC_RHO: "-0.9" }));
    assert.throws(() => applyDcRho({ DC_RHO: "0.5" }));
    assert.equal(DC_RHO, -0.1);
  } finally { setDcRho(DC_RHO_DEFAULT); }
});

test("predictWithModel dung rho hien hanh: rho = 0 cho xac suat hoa thap hon rho = -0.1", () => {
  const rows = [];
  const teams = ["a", "b", "c", "d"];
  let k = 0;
  for (let r = 0; r < 4; r++) for (const h of teams) for (const a of teams) if (h !== a) rows.push({ provider: "t", provider_fixture_id: String(k++), league_code: "X", season: "2026", kickoff_utc: `2026-0${1 + (k % 8)}-1${r}T12:00:00Z`, status: "FT", home_name: h, away_name: a, home_club_id: h, away_club_id: a, goals_home: (k * 7) % 4, goals_away: (k * 5) % 3 });
  const model = buildLeagueModel(rows)!;
  try {
    setDcRho(0); const p0 = predictWithModel(model, "a", "b")!;
    setDcRho(-0.1); const p1 = predictWithModel(model, "a", "b")!;
    assert.ok(p1.drawPct > p0.drawPct);
  } finally { setDcRho(DC_RHO_DEFAULT); }
});

const CSV = "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG\n" + "E0,01/08/25,A,B,1,0\nE0,02/08/25,x,,1,1\nE0,03/08/25,A,B,,\n";
test("parseResultsCsv: doc ti so, bo dong thieu ten hoac ti so", () => {
  const r = parseResultsCsv(CSV, "EPL", "2025");
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], { league: "EPL", season: "2025", date: "2025-08-01", home: "A", away: "B", hg: 1, ag: 0 });
  assert.deepEqual(parseResultsCsv("khong,phai,csv", "EPL", "2025"), []);
});

function synth(): ResultRow[] {
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pois = (l: number) => { let k = 0, p = Math.exp(-l), c = p; const u = rnd(); while (u > c && k < 12) { k++; p *= l / k; c += p; } return k; };
  const teams = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"], out: ResultRow[] = [];
  let day = 0;
  for (let round = 0; round < 6; round++) for (const h of teams) for (const a of teams) if (h !== a) {
    day++; const d = new Date(Date.UTC(2025, 7, 1) + Math.floor(day / 4) * 86400000).toISOString().slice(0, 10);
    out.push({ league: "EPL", season: "2025", date: d, home: h, away: a, hg: pois(1.5), ag: pois(1.2) });
  }
  return out;
}

test("backtestRho: co tran duoc cham, log-loss huu han, luoi chua rho = 0, rho tot nhat nam trong luoi", () => {
  const res = backtestRho(synth());
  assert.ok(res.n > 100);
  assert.equal(res.scores.length, RHO_GRID.length);
  assert.ok(res.atZero);
  for (const s of res.scores) assert.ok(Number.isFinite(s.logLoss) && s.logLoss > 0);
  assert.ok(RHO_GRID.includes(res.best!.rho));
  assert.ok(res.best!.logLoss <= res.atZero!.logLoss);
  assert.ok(res.actualDrawPct > 5 && res.actualDrawPct < 60);
});

test("backtestRho: khong du tran lich su thi tra n = 0, khong nem loi", () => {
  const res = backtestRho(synth().slice(0, 5));
  assert.equal(res.n, 0);
  assert.equal(res.best, null);
});

test("backtestRho chi dung tran TRUOC ngay do (khong ro ri tuong lai): doi ti so tran cuoi khong doi diem cac tran truoc", () => {
  const a = synth(), b = synth();
  b[b.length - 1] = { ...b[b.length - 1], hg: 9, ag: 0 };
  const ra = backtestRho(a.slice(0, -1)), rb = backtestRho(b.slice(0, -1));
  assert.deepEqual(ra.scores, rb.scores);
});

test("scoreMatrix van cong 1 voi moi rho trong luoi", () => {
  for (const rho of RHO_GRID) { let t = 0; scoreMatrix(1.4, 1.1, 10, rho).forEach((r) => r.forEach((x) => (t += x))); assert.ok(Math.abs(t - 1) < 1e-12); }
  assert.ok(outcome1x2(scoreMatrix(1.4, 1.1, 10, -0.2)).draw > outcome1x2(scoreMatrix(1.4, 1.1, 10, 0)).draw);
});
