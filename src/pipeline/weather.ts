// CT9 (WPF): uu tien du bao theo gio cua Open-Meteo (tinh bac theo dac ta 20/12), toa do san lay tu trang tran FotMob;
// khong duoc thi doc content.weather cua FotMob. Ghi vao baseline_scans.weather_pitch_condition truoc GD3.
// Open-Meteo goi mien phi chi cho phi thuong mai. Truong toa do cua FotMob va JSON Open-Meteo CHUA goi that.
// Ten truong cua content.weather CHUA kiem chung tren du lieu that: doc khong ra thi bo qua (khong doan) va in khoi goc ra log.
// San xau khong co nguon: giu nguyen neu da nhap tay.
import { FOTMOB_LEAGUES } from "./xgMatches.ts";
import { fotmobFixtures, pagePropsOf } from "../providers/fotmobReferee.ts";
import { sameFixture } from "../providers/nameMatch.ts";
import { parseWeather } from "./g3inputs.ts";

export function weatherFromMatchProps(props: any): string | null {
  const w = props?.content?.weather;
  const text = [w?.defaultDescription, w?.description].filter((x) => typeof x === "string").join(" ").toLowerCase();
  if (!text) return null;
  // Du bao "co the mua" chi tinh khi xac suat tu 50% tro len.
  const unsure = /chance|possible/.test(text) && !(Number(w?.precipChance) >= 50);
  const out = unsure ? [] : [/rain|drizzle|shower|thunder/.test(text) ? "RAIN" : "", /snow|sleet/.test(text) ? "SNOW" : ""].filter(Boolean);
  return out.join(",") || "NORMAL";
}

/** So do theo gio -> token. Mua/tuyet: trung binh 2 gio thi dau. San xau: mua 24h truoc >= 25mm, tuyet phu >= 10cm, hoac <= -2 do C. */
export function tokensFromHourly(hourly: any, kickoffUtc: string): string | null {
  const times: string[] = hourly?.time ?? [];
  const i = times.indexOf(new Date(kickoffUtc).toISOString().slice(0, 13) + ":00");
  if (i < 0) return null;
  const at = (k: string, from: number, to: number): number[] | null => {
    const xs = (hourly[k] ?? []).slice(Math.max(0, from), to);
    return xs.length && xs.every((x: unknown) => typeof x === "number") ? xs : null;
  };
  const rain = at("precipitation", i + 1, i + 3), snow = at("snowfall", i + 1, i + 3), gust = at("wind_gusts_10m", i, i + 3), temp = at("temperature_2m", i, i + 3);
  if (!rain || !snow || !gust || !temp) return null;   // thieu so do: khong doan
  const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
  const r = mean(rain), s = mean(snow), before = (at("precipitation", i - 23, i + 1) ?? []).reduce((a, b) => a + b, 0), depth = at("snow_depth", i, i + 1)?.[0] ?? 0;
  const out: string[] = [];
  if (s >= 0.1) out.push(s >= 1 ? "SNOW_HEAVY" : "SNOW_LIGHT");
  else if (r >= 0.5) out.push(r >= 7.5 ? "RAIN_HEAVY" : r >= 2.5 ? "RAIN_MODERATE" : "RAIN_LIGHT");
  if (Math.max(...gust) >= 50) out.push("WIND");
  if (before >= 25 || depth >= 0.1 || Math.min(...temp) <= -2) out.push("BAD_PITCH");
  return out.join(",") || "NORMAL";
}

async function openMeteo(props: any, kickoffUtc: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const json = async (url: string): Promise<any> => { const r = await fetchImpl(url, { signal: AbortSignal.timeout(20000) }); return r.ok ? r.json() : null; };
    const st = props?.content?.matchFacts?.infoBox?.Stadium;
    let lat = Number(st?.lat), lon = Number(st?.long);
    if (!(Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon))) {
      if (!st?.city) return null;
      const g = await json(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(st.city)}`);
      lat = Number(g?.results?.[0]?.latitude); lon = Number(g?.results?.[0]?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    }
    const f = await json(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation,snowfall,wind_gusts_10m,temperature_2m,snow_depth&past_days=1&forecast_days=3&timezone=UTC`);
    return tokensFromHourly(f?.hourly, kickoffUtc);
  } catch { return null; }
}

type Row = { match_id: string; kickoff_time_gmt7: string; league_code: string; home_team?: unknown; away_team?: unknown; weather_pitch_condition?: unknown };
export interface WeatherRepo { baselinesSince(from: string, to: string): Promise<unknown[]>; updateWeather(matchId: string, value: string): Promise<void> }

export async function fillWeather(repo: WeatherRepo, now: Date, fetchImpl: typeof fetch = fetch.bind(globalThis), log: (s: string) => void = console.log): Promise<number> {
  const page = async (url: string): Promise<any> => {
    try {
      const r = await fetchImpl(url, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
      return r.ok ? pagePropsOf(await r.text()) : null;
    } catch { return null; }
  };
  const rows = (await repo.baselinesSince(now.toISOString(), new Date(now.getTime() + 4 * 3600000).toISOString())) as Row[];
  const leagues = new Map<string, ReturnType<typeof fotmobFixtures>>();
  let written = 0;
  for (const b of rows) {
    const id = FOTMOB_LEAGUES[b.league_code as keyof typeof FOTMOB_LEAGUES];
    if (!id) continue;
    if (!leagues.has(b.league_code)) leagues.set(b.league_code, fotmobFixtures(await page(`https://www.fotmob.com/leagues/${id}/overview/league`)));
    const fx = { homeName: String(b.home_team), awayName: String(b.away_team), kickoffUtc: new Date(b.kickoff_time_gmt7).toISOString() };
    const hits = leagues.get(b.league_code)!.filter((f) => sameFixture(f, fx as never));
    if (hits.length !== 1) { log(`Thoi tiet: khong tim duy nhat tran ${fx.homeName} - ${fx.awayName}`); continue; }
    const props = await page(`https://www.fotmob.com${hits[0].pageUrl.split("#")[0]}`);
    const meteo = await openMeteo(props, fx.kickoffUtc, fetchImpl);
    let value = meteo ?? weatherFromMatchProps(props);
    log(`Thoi tiet ${fx.homeName} - ${fx.awayName}: ${value ?? "khong doc duoc"} | goc: ${JSON.stringify(props?.content?.weather ?? null).slice(0, 300)}`);
    if (!value) continue;
    if (parseWeather(b.weather_pitch_condition)?.badPitch && !value.includes("BAD_PITCH") && meteo === null) value = value === "NORMAL" ? "BAD_PITCH" : `${value},BAD_PITCH`;
    await repo.updateWeather(b.match_id, value);
    written++;
  }
  return written;
}
