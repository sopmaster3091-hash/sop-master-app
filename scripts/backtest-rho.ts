// Backtest rho Dixon-Coles tren CSV football-data.co.uk (5 giai VDQG). Chi doc, khong ghi database.
// Chay (can mang): node --experimental-strip-types --no-warnings scripts/backtest-rho.ts 2022,2023,2024,2025
//   hoac dung file CSV da tai san: ... scripts/backtest-rho.ts --file EPL:2024:duong/dan/E0.csv --file LALIGA:2024:duong/dan/SP1.csv
// Ket qua: bang log-loss theo rho. Chon rho co log-loss thap nhat (va ti le hoa du doan gan ti le hoa thuc), roi dat bien repo DC_RHO.
import { readFileSync } from "node:fs";
import { fdCsvUrl } from "../src/providers/footballDataCsv.ts";
import { backtestRho, parseResultsCsv } from "../src/pipeline/rhoBacktest.ts";
import type { ResultRow } from "../src/pipeline/rhoBacktest.ts";
import type { LeagueCode } from "../src/providers/types.ts";

const args = process.argv.slice(2);
const all: ResultRow[] = [];
const files = args.flatMap((a, i) => (args[i - 1] === "--file" ? [a] : []));
if (files.length) {
  for (const f of files) {
    const [league, season, ...rest] = f.split(":");
    all.push(...parseResultsCsv(readFileSync(rest.join(":"), "utf-8"), league, season));
  }
} else {
  const seasons = (args[0] || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!seasons.length) { console.error("Thieu mua. Vi du: ... backtest-rho.ts 2022,2023,2024,2025 (nam bat dau mua)"); process.exit(2); }
  for (const league of ["EPL", "LALIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1"] as LeagueCode[]) {
    for (const s of seasons) {
      const url = fdCsvUrl(league, s)!;
      try {
        const r = await fetch(url);
        if (!r.ok) { console.log(`${league} ${s}: HTTP ${r.status}`); continue; }
        const rows = parseResultsCsv(await r.text(), league, s);
        console.log(`${league} ${s}: ${rows.length} tran`);
        all.push(...rows);
      } catch (x) { console.log(`${league} ${s}: LOI ${x instanceof Error ? x.message : x}`); }
    }
  }
}
const res = backtestRho(all);
if (res.n === 0) { console.error("Khong co tran nao du dieu kien (moi doi can >= 6 tran truoc do trong cung mua)."); process.exit(1); }
console.log(`\nSo tran duoc cham: ${res.n}. Ti le hoa thuc te: ${res.actualDrawPct}%`);
console.log("rho      log-loss   hoa du doan");
for (const s of res.scores) console.log(`${String(s.rho).padEnd(8)} ${s.logLoss.toFixed(5)}    ${s.predictedDrawPct}%${s === res.best ? "   <- tot nhat" : ""}`);
if (res.best && res.atZero) console.log(`\nrho tot nhat = ${res.best.rho}; chenh so voi rho = 0: ${(res.atZero.logLoss - res.best.logLoss).toFixed(5)} log-loss/tran (nho => rho khong dang ke).`);
console.log("Dat bien repo DC_RHO = gia tri chon (Settings > Secrets and variables > Actions > Variables). De trong = mac dinh -0.1.");
