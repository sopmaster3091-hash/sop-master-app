// Cong thuc 3: Ma tran H2H 3 chieu. Ham thuan, khong goi mang.
//  Chieu 1: CLB vs CLB, time-decay 50/30/20 tren cac tran gan nhat (NetDiff theo ban thang, goc nhin doi NHA cua tran dang du doan).
//  Chieu 2: HLV vs HLV tai CLB hien tai = cac tran H2H tu ngay CA HAI HLV hien tai nham chuc.
//  Chieu 3: HLV vs HLV toan bo su nghiep: CHUA co nguon du lieu -> khong tinh, khong dien thay (D1).
import { h2hFactors } from "./context.ts";

/** TRONG SO THEO NHOM (khac CT1 xG, xem engine/xg.ts): H2H chi co toi da 5 tran nen chia 3 nhom lien tiep (5 -> 2/2/1) roi nhan 50/30/20. Co chu y KHONG doi sang trong so theo tung tran cua CT1. */
export const H2H_DECAY = [0.5, 0.3, 0.2];

/** Mot tran lich su, tinh theo goc nhin: homeGoals = ban cua CLB dang la doi NHA o tran sap toi. */
export interface H2HView { date: string; homeGoals: number; awayGoals: number }

/** Chia n tran (moi nhat truoc) thanh toi da 3 nhom lien tiep, deu nhat co the: 5 -> 2/2/1, 4 -> 2/1/1, 3 -> 1/1/1, 2 -> 1/1, 1 -> 1. */
export function recencyGroups(n: number): number[] {
  if (n <= 0) return [];
  const g = Math.min(3, n), base = Math.floor(n / g), extra = n % g;
  return Array.from({ length: g }, (_, i) => base + (i < extra ? 1 : 0));
}

/** NetDiff co trong so: tong w_i * (hieu so ban trung binh cua nhom i) / tong w_i cua cac nhom co tran. null neu khong co tran nao. */
export function netDiffWeighted(diffsNewestFirst: number[]): number | null {
  const sizes = recencyGroups(diffsNewestFirst.length);
  if (!sizes.length) return null;
  let i = 0, num = 0, den = 0;
  sizes.forEach((sz, gi) => {
    const g = diffsNewestFirst.slice(i, i + sz); i += sz;
    num += H2H_DECAY[gi] * (g.reduce((s, x) => s + x, 0) / g.length);
    den += H2H_DECAY[gi];
  });
  return num / den;
}

export interface H2HMatrix {
  netDiff: number | null;
  /** Chieu 2: so tran giua hai HLV hien tai va ti le thang cua moi ben (hoa tinh 0). null khi khong xac dinh duoc (thieu ngay nham chuc). */
  mgrCurrent: { n: number; homeWinRate: number; awayWinRate: number } | null;
  impact: number;
  home: number; away: number;      // homeH2HFactor, awayH2HFactor (da kep 0.85..1.15)
  dims: { club: number; mgrCurrent: number | null; mgrCareer: null };
}

/** views: moi nhat truoc. tenureStart: ngay (YYYY-MM-DD) ca hai HLV hien tai cung dang nham chuc, null neu khong biet. */
export function h2hMatrix3D(views: H2HView[], tenureStart: string | null): H2HMatrix | null {
  const net = netDiffWeighted(views.map((v) => v.homeGoals - v.awayGoals));
  if (net === null) return null;
  let mgr: H2HMatrix["mgrCurrent"] = null;
  if (tenureStart) {
    const m = views.filter((v) => v.date >= tenureStart);
    mgr = m.length ? { n: m.length, homeWinRate: m.filter((v) => v.homeGoals > v.awayGoals).length / m.length, awayWinRate: m.filter((v) => v.awayGoals > v.homeGoals).length / m.length } : { n: 0, homeWinRate: 0, awayWinRate: 0 };
  }
  const f = h2hFactors(net, mgr?.homeWinRate ?? 0, mgr?.awayWinRate ?? 0);
  const impact = 0.05 * net + 0.05 * ((mgr?.homeWinRate ?? 0) - (mgr?.awayWinRate ?? 0));
  return { netDiff: net, mgrCurrent: mgr, impact, home: f.home, away: f.away, dims: { club: views.length, mgrCurrent: mgr ? mgr.n : null, mgrCareer: null } };
}
