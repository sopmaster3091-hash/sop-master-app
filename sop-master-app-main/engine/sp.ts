// Bong chet. Quyet dinh 16.2 so 2: he so 0.25 moi ben, gioi han +-0.25.
export interface SetPieceTeam { att: number; xga: number } // xG tan cong, xGA phong ngu bong chet (time-decay)

/** SP_Edge = (att - xGA)_nha - (att - xGA)_khach. */
export function spEdge(home: SetPieceTeam, away: SetPieceTeam): number {
  return home.att - home.xga - (away.att - away.xga);
}

export function spAdjust(edgeValue: number, k = 0.25, cap = 0.25): { home: number; away: number } {
  const d = Math.min(cap, Math.max(-cap, k * edgeValue));
  return { home: d, away: -d };
}

export const SP_EDGE_G3_TRIGGER = 0.3; // khoi diem, chinh sau 100 tran
