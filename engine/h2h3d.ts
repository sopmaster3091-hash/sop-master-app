// Cong thuc 3: Ma tran H2H 3 chieu. Ham thuan, khong goi mang.
//  Chieu 1: CLB vs CLB, time-decay 50/30/20 tren cac tran gan nhat (NetDiff theo ban thang, goc nhin doi NHA cua tran dang du doan).
//  Chieu 2: HLV vs HLV tai CLB hien tai = cac tran H2H tu ngay CA HAI HLV hien tai nham chuc.
//  Chieu 3: HLV vs HLV toan bo su nghiep (bang coach_h2h_career). Thieu thi dong gop 0, khong dien thay (D1).
//  Dac ta 20/12: Impact = 0.05*NetDiff + 0.05*dWin2 (can >= 2 tran) + 0.03*dWin3 (can >= 5 tran).
import { clamp } from "./xg.ts";

export const MGR_CURRENT_MIN = 2, MGR_CAREER_MIN = 5;
/** Goc nhin HLV doi NHA. */
export interface CareerRecord { homeWins: number; draws: number; awayWins: number }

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
  home: number; away: number;      // homeH2HFactor, awayH2HFactor (da kep 0.90..1.10)
  dims: { club: number; mgrCurrent: number | null; mgrCareer: number | null };
}

/** views: moi nhat truoc. tenureStart: ngay (YYYY-MM-DD) ca hai HLV hien tai cung dang nham chuc, null neu khong biet. */
export function h2hMatrix3D(views: H2HView[], tenureStart: string | null, career: CareerRecord | null = null): H2HMatrix | null {
  const net = netDiffWeighted(views.map((v) => v.homeGoals - v.awayGoals));
  const cn = career ? career.homeWins + career.draws + career.awayWins : 0;
  if (net === null && cn < MGR_CAREER_MIN) return null;
  let mgr: H2HMatrix["mgrCurrent"] = null;
  if (tenureStart) {
    const m = views.filter((v) => v.date >= tenureStart);
    mgr = m.length ? { n: m.length, homeWinRate: m.filter((v) => v.homeGoals > v.awayGoals).length / m.length, awayWinRate: m.filter((v) => v.awayGoals > v.homeGoals).length / m.length } : { n: 0, homeWinRate: 0, awayWinRate: 0 };
  }
  const d2 = mgr && mgr.n >= MGR_CURRENT_MIN ? mgr.homeWinRate - mgr.awayWinRate : 0;
  const d3 = career && cn >= MGR_CAREER_MIN ? (career.homeWins - career.awayWins) / cn : 0;
  // Doi dau chi tinh khi co tu 3 lan gap (backtest 2019-2026: 1-2 lan khong co tac dung). 1 ban lech = 5%, tran 10%.
  const impact = (views.length >= 3 ? 0.05 * (net ?? 0) : 0) + 0.05 * d2 + 0.03 * d3;
  return { netDiff: net, mgrCurrent: mgr, impact, home: clamp(1 + impact, 0.9, 1.1), away: clamp(1 - impact, 0.9, 1.1), dims: { club: views.length, mgrCurrent: mgr ? mgr.n : null, mgrCareer: career ? cn : null } };
}
