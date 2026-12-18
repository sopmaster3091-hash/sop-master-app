import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatchLive, dueLiveStages } from "../src/liveDispatch.ts";
import { MemoryRepo, CLUBS } from "./helpers.ts";

const KO = new Date("2026-12-14T17:30:00Z");   // 00:30 GMT+7 ngay 15/12
const mk = (repo: MemoryRepo) => repo.baselines.set("m1", { match_id: "m1", kickoff_time_gmt7: KO.toISOString(), league_code: "SERIE_A", home_team: "Atalanta", away_team: "Genoa" } as never);
const at = (minBefore: number) => new Date(KO.getTime() - minBefore * 60000);

test("Worker chi goi GitHub khi co tran trong lich GD1 dang o cua so GD2/GD3 va chua quet xong", async () => {
  const repo = new MemoryRepo(CLUBS); mk(repo);
  assert.deepEqual(await dueLiveStages(repo, at(250)), [], "con xa");
  assert.deepEqual((await dueLiveStages(repo, at(170))).map((x) => x.stage), ["G2A"]);
  assert.deepEqual((await dueLiveStages(repo, at(100))).map((x) => x.stage), ["G2B"]);
  assert.deepEqual((await dueLiveStages(repo, at(70))).map((x) => x.stage), []);
  assert.deepEqual((await dueLiveStages(repo, at(25))).map((x) => x.stage), ["G3B"]);
  assert.deepEqual((await dueLiveStages(repo, at(50))).map((x) => x.stage), ["G3A"]);
  assert.deepEqual((await dueLiveStages(repo, at(8))).map((x) => x.stage), ["G3C"]);
  assert.deepEqual((await dueLiveStages(repo, at(5))).map((x) => x.stage), ["G3C"], "T-5 van con cua so (cu: bi lo)");
  assert.deepEqual(await dueLiveStages(repo, at(0)), [], "da bong lan thi khong goi");
  assert.deepEqual(await dueLiveStages(new MemoryRepo(CLUBS), at(170)), [], "khong co tran GD1 thi khong goi");

  repo.clock = at(168);
  await repo.logScans([{ match_id: "m1", stage: "G2A", ok: true }]);
  assert.deepEqual(await dueLiveStages(repo, at(165)), [], "G2A da xong");
  const r2 = new MemoryRepo(CLUBS); mk(r2); r2.clock = at(170);
  await r2.logScans([{ match_id: "m1", stage: "G2A", ok: false }]);
  assert.deepEqual(await dueLiveStages(r2, at(165)), [], "vua loi 5 phut, doi thu lai");
  assert.deepEqual((await dueLiveStages(r2, at(154))).map((x) => x.stage), ["G2A"], "qua 15 phut thi thu lai");
});

test("dispatchLive: goi dung API GitHub, 204 la thanh cong, thieu khoa thi khong goi", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const f = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(null, { status: 204 }); }) as unknown as typeof fetch;
  const ok = await dispatchLive({ GH_DISPATCH_TOKEN: "tok", GH_REPO: "u/r" }, f);
  assert.equal(ok.ok, true);
  assert.equal(seen!.url, "https://api.github.com/repos/u/r/actions/workflows/van-hanh.yml/dispatches");
  assert.deepEqual(JSON.parse(String(seen!.init.body)), { ref: "main", inputs: { task: "chay-gd2-gd3" } });
  assert.equal((seen!.init.headers as Record<string, string>).Authorization, "Bearer tok");
  const bad = await dispatchLive({ GH_DISPATCH_TOKEN: "tok", GH_REPO: "u/r" }, (async () => new Response("Bad credentials", { status: 401 })) as unknown as typeof fetch);
  assert.equal(bad.ok, false); assert.equal(bad.status, 401);
  let called = false;
  const none = await dispatchLive({}, (async () => { called = true; return new Response(null, { status: 204 }); }) as unknown as typeof fetch);
  assert.equal(none.ok, false); assert.equal(called, false);
});
