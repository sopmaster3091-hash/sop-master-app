/**
 * SOP MASTER 2026-2027 - BƯỚC 1: CÀO THÔ TỔNG xG VÀ xG BÓNG CHẾT (SET-PIECE xG/xGA) TỪ FOTMOB
 * 
 * Mục đích:
 * Cào chỉ số xG của 10 trận gần nhất cho Đội Nhà và Đội Khách từ FotMob API.
 * Đã phân định chính xác vị trí Home/Away ở từng trận quá khứ để bóc tách:
 * 1. Tổng xG ghi được (homeTotalXgList, awayTotalXgList) -> Đầu vào cho Công thức 1 (calc_weightedXG)
 * 2. xG Bóng chết Tấn công (homeSpXgAttacking, awaySpXgAttacking) -> Đầu vào cho Công thức 5 (calc_setPieceEdge)
 * 3. xG Bóng chết Phòng ngự (homeSpXgDefending, awaySpXgDefending) -> Đầu vào cho Công thức 5 (calc_setPieceEdge)
 */

// B5 Stealth Headers giả lập Chrome 128 (chống Cloudflare/FotMob WAF 403)
export const FOTMOB_STEALTH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
  "Referer": "https://www.fotmob.com/",
  "Origin": "https://www.fotmob.com",
  "Sec-Ch-Ua": '"Chromium";v="128", "Not;A=Brand";v="24", "Google Chrome";v="128"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "empty",
  "Sec-Fetch-Mode": "cors",
  "Sec-Fetch-Site": "same-origin"
};

export interface MatchXgDetail {
  homeXg: number;         // Tổng xG Đội nhà ghi được
  awayXg: number;         // Tổng xG Đội khách ghi được
  homeSpXg: number;       // xG Bóng chết Tấn công Đội nhà
  awaySpXg: number;       // xG Bóng chết Tấn công Đội khách
  homeTeamId?: number;    // ID Đội nhà trên FotMob
  awayTeamId?: number;    // ID Đội khách trên FotMob
}

export interface Step1RawXgOutput {
  // 1. Tổng xG cho Công thức 1 (calc_weightedXG)
  homeTotalXgList: number[];
  awayTotalXgList: number[];

  // 2. xG Bóng chết cho Công thức 5 (calc_setPieceEdge)
  homeSpXgAttacking: number[]; // SP_xG_Attacking Đội nhà
  homeSpXgDefending: number[]; // SP_xGA_Defending Đội nhà (xG bóng chết phải chịu)
  awaySpXgAttacking: number[]; // SP_xG_Attacking Đội khách
  awaySpXgDefending: number[]; // SP_xGA_Defending Đội khách (xG bóng chết phải chịu)
}

/**
 * Bóc tách chi tiết Tổng xG và xG Bóng chết từ JSON trận đấu FotMob
 */
export function parseFotmobMatchXgDetails(data: any): MatchXgDetail | null {
  const periodStats = data?.content?.stats?.Periods?.All?.stats ?? [];
  const shots = data?.content?.shotmap?.shots ?? [];
  const homeTeamId = data?.header?.teams?.[0]?.id;
  const awayTeamId = data?.header?.teams?.[1]?.id;

  let homeXg = 0;
  let awayXg = 0;

  // Lấy tổng xG từ bảng Thống kê chung (Periods.All.stats)
  for (const group of periodStats) {
    for (const item of group?.stats ?? []) {
      if (item?.key === "expected_goals" || item?.title === "Expected goals (xG)") {
        const statsArray = item?.stats ?? [];
        homeXg = parseFloat(statsArray[0]) || 0;
        awayXg = parseFloat(statsArray[1]) || 0;
      }
    }
  }

  // Phân loại các tình huống bóng chết (Corner, SetPiece, FreeKick, DirectFreekick, Penalty)
  const SET_PIECE_SITUATIONS = new Set([
    "SetPiece",
    "Corner",
    "FromCorner",   // ten that cua FotMob (log 18/12/2026: RegularPlay, FreeKick, FromCorner, FastBreak, SetPiece, ThrowInSetPiece); nem bien (ThrowInSetPiece) KHONG tinh theo yeu cau
    "FreeKick",
    "DirectFreekick",
    "Penalty"
  ]);

  let homeSpXg = 0;
  let awaySpXg = 0;

  // Cộng dồn xG từ danh sách cú sút (Shotmap)
  for (const shot of shots) {
    const situation = shot?.situation;
    const xgVal = parseFloat(shot?.expectedGoals) || 0;
    const teamId = shot?.teamId;

    if (SET_PIECE_SITUATIONS.has(situation)) {
      if (teamId === homeTeamId) {
        homeSpXg += xgVal;
      } else if (teamId === awayTeamId) {
        awaySpXg += xgVal;
      }
    }
  }

  return {
    homeXg: Number(homeXg.toFixed(2)),
    awayXg: Number(awayXg.toFixed(2)),
    homeSpXg: Number(homeSpXg.toFixed(2)),
    awaySpXg: Number(awaySpXg.toFixed(2)),
    homeTeamId,
    awayTeamId
  };
}

export interface MatchCards { referee: string | null; hf: number; af: number; hy: number; ay: number; hr: number; ar: number }

/**
 * Trang tran FotMob -> ten trong tai + pham loi + the vang/do moi doi (cho CCRI). Doc: content.matchFacts.infoBox.Referee.text va
 * content.stats.Periods.All.stats[].stats[] (key fouls / yellow_cards / red_cards, [nha, khach]). Thieu pham loi hoac the vang -> null (khong doan).
 * Khong thay muc the do thi coi la 0 (FotMob chi liet ke the do khi co).
 */
export function parseFotmobMatchCards(data: any): MatchCards | null {
  const groups: any[] = data?.content?.stats?.Periods?.All?.stats ?? [];
  const pair = (key: string, title: RegExp): [number, number] | null => {
    for (const g of groups) for (const it of g?.stats ?? []) {
      if (it?.key === key || title.test(String(it?.title ?? ""))) {
        const [a, b] = it?.stats ?? [], x = Number(a), y = Number(b);
        if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
      }
    }
    return null;
  };
  const fouls = pair("fouls", /^fouls/i), yellow = pair("yellow_cards", /^yellow/i), red = pair("red_cards", /^red/i);
  if (!fouls || !yellow) return null;
  const t = data?.content?.matchFacts?.infoBox?.Referee?.text;
  const ref = typeof t === "string" ? t.replace(/\s+/g, " ").trim() : "";
  return { referee: ref.length >= 3 && ref.length <= 60 ? ref : null, hf: fouls[0], af: fouls[1], hy: yellow[0], ay: yellow[1], hr: red ? red[0] : 0, ar: red ? red[1] : 0 };
}

export const FOTMOB_PAGE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml",
  "Accept-Language": "en-US,en;q=0.9"
};

/** Trang tran FotMob (cong khai) -> pageProps (cung dang voi /api/matchDetails: general, header, content...). null neu khong doc duoc. */
export function fotmobPageProps(html: string): any {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  try { return raw ? JSON.parse(raw)?.props?.pageProps ?? null : null; } catch { return null; }
}

/**
 * Cào xG 1 trận. API /api/matchDetails hiện trả 404/403 (log 18/12/2026) nên có pageUrl thì đọc TRANG TRẬN trước
 * (vd "/matches/lazio-vs-frosinone/2t636u#5749794"; bỏ tiền tố ngôn ngữ để tiêu đề thống kê là tiếng Anh), lỗi mới quay về API.
 */
export async function fetchSingleMatchDetails(matchId: string | number, pageUrl?: string, onProps?: (props: any) => void): Promise<MatchXgDetail | null> {
  if (pageUrl && pageUrl.startsWith("/matches/")) {
    try {
      const res = await fetch(`https://www.fotmob.com${pageUrl.split("#")[0]}`, { headers: FOTMOB_PAGE_HEADERS, redirect: "follow", signal: AbortSignal.timeout(20000) });
      if (res.ok) {
        const props = fotmobPageProps(await res.text());
        if (props) {
          if (onProps) onProps(props);   // cho phep lay them the phat/trong tai tu cung trang, khong tai lai
          // Trang tai duoc nhung khong co xG (vd vong loai cup, tran it du lieu) = KHONG co du lieu, khong phai bi chan -> tra ve 0/0, khong thu API
          return parseFotmobMatchXgDetails(props);
        }
        console.warn(`⚠️ Match ${matchId}: trang tai duoc nhung khong co __NEXT_DATA__ (nghi bi chan/thu thach), thử API`);
      } else if (res.status === 404 || res.status === 410) {
        return parseFotmobMatchXgDetails(null);   // trang khong ton tai = khong co du lieu (khong dem la bi chan)
      } else console.warn(`⚠️ Match ${matchId}: trang FotMob HTTP ${res.status}, thử API`);
    } catch (err) { console.warn(`⚠️ Match ${matchId}: lỗi đọc trang (${err instanceof Error ? err.message : err}), thử API`); }
  }
  const url = `https://www.fotmob.com/api/matchDetails?matchId=${encodeURIComponent(matchId)}`;
  try {
    const res = await fetch(url, { headers: FOTMOB_STEALTH_HEADERS });
    if (!res.ok) {
      console.warn(`⚠️ Match ${matchId}: FotMob HTTP ${res.status}`);
      return null;
    }
    const data = await res.json();
    return parseFotmobMatchXgDetails(data);
  } catch (err) {
    console.error(`❌ Lỗi cào Match ${matchId}:`, err);
    return null;
  }
}

/**
 * HÀM CHÍNH BƯỚC 1: Cào thô 10 trận xG gần nhất cho Đội Nhà và Đội Khách
 * 
 * @param homeMatchIds Mảng 10 matchId gần nhất của Đội Nhà (xếp từ mới đến cũ)
 * @param awayMatchIds Mảng 10 matchId gần nhất của Đội Khách (xếp từ mới đến cũ)
 * @param homeTeamId (Tùy chọn) ID FotMob của Đội Nhà
 * @param awayTeamId (Tùy chọn) ID FotMob của Đội Khách
 */
export async function executeStep1FullXg(
  homeMatchIds: (string | number)[],
  awayMatchIds: (string | number)[],
  homeTeamId?: number,
  awayTeamId?: number
): Promise<Step1RawXgOutput> {
  // Khởi tạo các mảng dữ liệu cho Đội Nhà
  const homeTotalXgList: number[] = [];
  const homeSpXgAttacking: number[] = [];
  const homeSpXgDefending: number[] = [];

  console.log("🔄 [Bước 1] Đang cào 10 trận gần nhất của Đội Nhà từ FotMob...");
  for (const id of homeMatchIds.slice(0, 10)) {
    const res = await fetchSingleMatchDetails(id);
    if (!res) continue;

    if (homeTeamId && res.awayTeamId === homeTeamId) {
      // Đội nhà đá trên sân khách ở trận này
      homeTotalXgList.push(res.awayXg);
      homeSpXgAttacking.push(res.awaySpXg);
      homeSpXgDefending.push(res.homeSpXg); // xGA bóng chết là xG bóng chết của đối phương (Home)
    } else {
      // Đội nhà đá trên sân nhà ở trận này
      homeTotalXgList.push(res.homeXg);
      homeSpXgAttacking.push(res.homeSpXg);
      homeSpXgDefending.push(res.awaySpXg); // xGA bóng chết là xG bóng chết của đối phương (Away)
    }
    // Nghỉ 150ms để không bị dán cờ spam API
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  // Khởi tạo các mảng dữ liệu cho Đội Khách
  const awayTotalXgList: number[] = [];
  const awaySpXgAttacking: number[] = [];
  const awaySpXgDefending: number[] = [];

  console.log("🔄 [Bước 1] Đang cào 10 trận gần nhất của Đội Khách từ FotMob...");
  for (const id of awayMatchIds.slice(0, 10)) {
    const res = await fetchSingleMatchDetails(id);
    if (!res) continue;

    if (awayTeamId && res.awayTeamId === awayTeamId) {
      // Đội khách đá trên sân khách ở trận này
      awayTotalXgList.push(res.awayXg);
      awaySpXgAttacking.push(res.awaySpXg);
      awaySpXgDefending.push(res.homeSpXg);
    } else {
      // Đội khách đá trên sân nhà ở trận này
      awayTotalXgList.push(res.homeXg);
      awaySpXgAttacking.push(res.homeSpXg);
      awaySpXgDefending.push(res.awaySpXg);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  console.log(`✅ [Bước 1 Hoàn thành] Đã thu thập đủ xG Tổng và xG Bóng chết cho 2 đội.`);

  return {
    homeTotalXgList,
    awayTotalXgList,
    homeSpXgAttacking,
    homeSpXgDefending,
    awaySpXgAttacking,
    awaySpXgDefending
  };
}
