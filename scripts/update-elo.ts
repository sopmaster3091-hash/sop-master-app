// Cap nhat data/clubelo.json tu trang cong khai https://clubelo.com/Ranking (chay moi thu Hai). Ton trong robots.txt.
// Trang doi bo cuc / bi chan / thieu CLB -> bao loi va GIU NGUYEN ban cu.
import { readFileSync, writeFileSync } from "node:fs";
import { parseRanking, robotsAllows } from "../src/pipeline/eloPage.ts";

const PAGE = "https://clubelo.com/Ranking", FILE = new URL("../data/clubelo.json", import.meta.url);
const get = (url: string) => fetch(url, { headers: { "user-agent": "sop-master-app (cap nhat Elo moi tuan)", accept: "text/html" }, signal: AbortSignal.timeout(60000) });

const robots = await get("https://clubelo.com/robots.txt");
if (robots.ok && !robotsAllows(await robots.text(), "/Ranking")) throw new Error("robots.txt cua clubelo.com khong cho tu dong doc /Ranking: hay luu trang bang tay");
const res = await get(PAGE);
if (!res.ok) throw new Error(`clubelo.com tra ${res.status}: giu ban cu`);
const clubs = parseRanking(await res.text());
const old = (JSON.parse(readFileSync(FILE, "utf8")) as { clubs: unknown[] }).clubs.length;
if (clubs.length < old * 0.9) throw new Error(`chi doc duoc ${clubs.length}/${old} CLB (doi bo cuc?): giu ban cu`);
writeFileSync(FILE, JSON.stringify({ asOf: new Date().toISOString().slice(0, 10), source: PAGE, clubs }));
console.log(`Da cap nhat Elo: ${clubs.length} CLB`);
