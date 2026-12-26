// Đọc các đầu vào của công thức 4, 5, 9 từ cột của baseline_scans. Thiếu thì trả null, KHÔNG điền thay (D1).
//   weather_pitch_condition : chuỗi, ví dụ "NORMAL", "RAIN", "SNOW", "BAD_PITCH", hoặc ghép "RAIN,BAD_PITCH" (cũng nhận: mua, tuyet, san xau)
//   defensive_errors_stat   : {"home": 2, "away": 1} (hoặc {"home": {"errors": 2}, ...})
//   setpiece_xg_xga_stat    : {"home": {"att": 0.45, "xga": 0.30}, "away": {"att": 0.30, "xga": 0.40}}
import type { WeatherFlags } from "../../engine/index.ts";

const fold = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
const num = (x: unknown): number | null => (x === null || x === undefined || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);

/** null = chưa có dữ liệu thời tiết. {false,false,false} = sân bình thường (đã xác nhận). */
export function parseWeather(raw: unknown): WeatherFlags | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const t = fold(raw);
  const rain = /rain|mua/.test(t), snow = /snow|tuyet/.test(t), badPitch = /bad|xau|pitch|waterlogged|sinh lay/.test(t);
  const wind = /wind/.test(t);
  const rainLevel = /rain_heavy/.test(t) ? "heavy" : /rain_moderate/.test(t) ? "moderate" : /rain_light/.test(t) ? "light" : undefined;
  const snowLevel = /snow_heavy/.test(t) ? "heavy" : /snow_light/.test(t) ? "light" : undefined;
  if (rain || snow || badPitch || wind) return { rain, snow, badPitch, ...(rainLevel ? { rainLevel } : {}), ...(snowLevel ? { snowLevel } : {}), ...(wind ? { wind } : {}) };
  return /normal|binh thuong|ok|clear|kho/.test(t) ? { rain: false, snow: false, badPitch: false } : null;
}

export function parseDefErrors(raw: unknown): { home: number | null; away: number | null } | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const side = (v: unknown): number | null => (v && typeof v === "object" ? num((v as Record<string, unknown>).errors) : num(v));
  const home = side(o.home), away = side(o.away);
  return home === null && away === null ? null : { home, away };
}

export interface SetPiece { att: number; xga: number }
export function parseSetPiece(raw: unknown): { home: SetPiece; away: SetPiece } | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, { att?: unknown; xga?: unknown } | undefined>;
  const one = (v: { att?: unknown; xga?: unknown } | undefined): SetPiece | null => {
    const att = num(v?.att), xga = num(v?.xga);
    return att === null || xga === null ? null : { att, xga };
  };
  const home = one(o.home), away = one(o.away);
  return home && away ? { home, away } : null;
}

export function readG3Inputs(b: Record<string, unknown>) {
  return {
    weather: parseWeather(b.weather_pitch_condition),
    defErrors: parseDefErrors(b.defensive_errors_stat),
    setPiece: parseSetPiece(b.setpiece_xg_xga_stat),
  };
}
