// CT9 (WPF): lay thoi tiet tu trang tran FotMob (content.weather) va ghi vao baseline_scans.weather_pitch_condition truoc GD3.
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
    let value = weatherFromMatchProps(props);
    log(`Thoi tiet ${fx.homeName} - ${fx.awayName}: ${value ?? "khong doc duoc"} | goc: ${JSON.stringify(props?.content?.weather ?? null).slice(0, 300)}`);
    if (!value) continue;
    if (parseWeather(b.weather_pitch_condition)?.badPitch) value = value === "NORMAL" ? "BAD_PITCH" : `${value},BAD_PITCH`;
    await repo.updateWeather(b.match_id, value);
    written++;
  }
  return written;
}
