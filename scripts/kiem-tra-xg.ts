// Soi MOT tran FotMob: in tong xG, xG bong chet tinh duoc va TAP GIA TRI `situation` that cua cac cu sut (de chot danh sach tinh huong bong chet). Chi doc, khong ghi.
// Chay: FOTMOB_MATCH_ID=4506123 node --experimental-strip-types --no-warnings scripts/kiem-tra-xg.ts
import { FOTMOB_STEALTH_HEADERS, parseFotmobMatchXgDetails } from "./step1-fetch-raw-xg-fotmob.ts";

const id = process.env.FOTMOB_MATCH_ID;
if (!id) throw new Error("thieu FOTMOB_MATCH_ID");
const r = await fetch(`https://www.fotmob.com/api/matchDetails?matchId=${encodeURIComponent(id)}`, { headers: FOTMOB_STEALTH_HEADERS });
console.log("HTTP", r.status);
if (!r.ok) process.exit(1);
const data = await r.json();
const shots: { situation?: string; expectedGoals?: number }[] = data?.content?.shotmap?.shots ?? [];
const by = new Map<string, { n: number; xg: number }>();
for (const s of shots) { const k = String(s.situation); const v = by.get(k) ?? { n: 0, xg: 0 }; v.n++; v.xg += Number(s.expectedGoals) || 0; by.set(k, v); }
console.log("So cu sut:", shots.length);
console.log("situation that cua FotMob:", Object.fromEntries([...by].map(([k, v]) => [k, { cu_sut: v.n, xg: Math.round(v.xg * 100) / 100 }])));
console.log("Ket qua parse (dang dung):", parseFotmobMatchXgDetails(data));
