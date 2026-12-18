// Soi MOT tran FotMob: in tong xG, xG bong chet tinh duoc va TAP GIA TRI `situation` that cua cac cu sut. Chi doc, khong ghi.
// Chay: FOTMOB_MATCH_ID=4506123 node --experimental-strip-types --no-warnings scripts/kiem-tra-xg.ts
// Thieu FOTMOB_MATCH_ID: in huong dan va thoat 0 (khong lam do chay) - job nay chi co y nghia khi co ma tran cu the.
import { FOTMOB_STEALTH_HEADERS, parseFotmobMatchXgDetails } from "./step1-fetch-raw-xg-fotmob.ts";

const id = process.env.FOTMOB_MATCH_ID?.trim();
if (!id) {
  console.log("Chua nhap FOTMOB_MATCH_ID -> bo qua. Lay ma tran tu duong dan fotmob.com/matches/<ten>/<ma>#<MA_TRAN> roi nhap vao o tham so khi Run workflow.");
  console.log("Luu y: neu tac vu nap-xg dang bi FotMob chan (HTTP 403/404) thi tac vu nay cung se bi chan.");
  process.exit(0);
}
const r = await fetch(`https://www.fotmob.com/api/matchDetails?matchId=${encodeURIComponent(id)}`, { headers: FOTMOB_STEALTH_HEADERS, signal: AbortSignal.timeout(20000) });
console.log("HTTP", r.status);
if (!r.ok) { console.error(r.status === 403 || r.status === 404 ? "FotMob chan/doi duong dan API (khong phai loi code)." : "Loi HTTP."); process.exit(1); }
const data = await r.json();
const shots: { situation?: string; expectedGoals?: number }[] = data?.content?.shotmap?.shots ?? [];
const by = new Map<string, { n: number; xg: number }>();
for (const s of shots) { const k = String(s.situation); const v = by.get(k) ?? { n: 0, xg: 0 }; v.n++; v.xg += Number(s.expectedGoals) || 0; by.set(k, v); }
console.log("So cu sut:", shots.length);
console.log("situation that cua FotMob:", Object.fromEntries([...by].map(([k, v]) => [k, { cu_sut: v.n, xg: Math.round(v.xg * 100) / 100 }])));
console.log("Ket qua parse (dang dung):", parseFotmobMatchXgDetails(data));
