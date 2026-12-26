// Ghi xG vao team_xg_history (CT1-xG, CT5 SP_Edge doc tu bang nay).
// Che do 1 (lay tu FotMob): node --experimental-strip-types --no-warnings scripts/ingest-xg.ts [data/xg-matches.json]
//   File la mang [{ "matchId": 4506123, "date": "2026-12-12", "home": "Liverpool", "away": "Leeds United" }, ...]. Ten doi phai ghep duoc voi CLB (team_aliases).
// Che do 2 (co san dong): ... scripts/ingest-xg.ts --rows duong/dan/rows.json   (mang {team,match_date,opponent,xg,xga,sp_xg,sp_xga})
// Bien moi truong: SUPABASE_URL, SUPABASE_SERVICE_KEY. FotMob co the chan (WAF): bi chan lien tiep thi dung, phan da lay van duoc ghi.
import { readFileSync } from "node:fs";
import { SupabaseRepo } from "../src/repo.ts";
import { ingestXg, validRows } from "../src/pipeline/xgIngest.ts";
import type { XgMatchRef } from "../src/pipeline/xgIngest.ts";
import { fetchSingleMatchDetails, parseFotmobMatchCards, parseFotmobMatchStyle } from "./step1-fetch-raw-xg-fotmob.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL hoac SUPABASE_SERVICE_KEY");
const repo = new SupabaseRepo(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const args = process.argv.slice(2);
const rowsFile = args[args.indexOf("--rows") + 1];

if (args.includes("--rows")) {
  const { ok, bad } = validRows(JSON.parse(readFileSync(rowsFile, "utf8")));
  await repo.upsertXgHistory(ok as unknown as Record<string, unknown>[]);
  console.log(JSON.stringify({ rowsWritten: ok.length, rowsRejected: bad }, null, 2));
} else {
  const file = args[0] ?? new URL("../data/xg-matches.json", import.meta.url).pathname;
  const all = JSON.parse(readFileSync(file, "utf8")) as XgMatchRef[];
  // Chi lay tran MOI: bo tran da co trong match_card_history (da nap lan truoc, xG va the phat ghi cung luc). Dat XG_FORCE=1 de lay lai tat ca.
  let matches = all;
  if (!e.XG_FORCE && all.length) {
    try {
      const done = new Set((await repo.loadCardHistory(all.reduce((m, x) => (x.date < m ? x.date : m), all[0].date))).map((r) => r.fotmob_match_id));
      matches = all.filter((m) => !done.has(String(m.matchId)));
      console.log(`Danh sach ${all.length} tran: da nap truoc do ${all.length - matches.length}, can lay moi ${matches.length}.`);
      // Da co du lieu tu lan truoc: chi xet tran da gan day (mac dinh 10 ngay). Tran cu ma FotMob khong co thong ke (vong loai cup, dau mua) se khong co ve sau, khong thu lai moi tuan.
      if (done.size > 0) {
        const days = Number(e.XG_RECENT_DAYS) > 0 ? Number(e.XG_RECENT_DAYS) : 10;
        const cutoff = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
        const before = matches.length;
        matches = matches.filter((m) => m.date >= cutoff);
        console.log(`Chi lay tran tu ${cutoff} tro di (XG_RECENT_DAYS=${days}): bo ${before - matches.length} tran cu chua co du lieu. Dat XG_FORCE=1 de lay lai tat ca.`);
      }
    } catch (x) { console.log(`Khong doc duoc match_card_history (${x instanceof Error ? x.message : x}) -> lay het ${all.length} tran.`); }
  }
  // API /api/matchDetails da chet (404): tran khong co pageUrl thi khong lay duoc.
  const noUrl = matches.filter((m) => !m.pageUrl).length;
  if (noUrl) {
    console.log(`Bo ${noUrl} tran khong co pageUrl (khong co duong dan trang tran).`);
    matches = matches.filter((m) => m.pageUrl);
    if (matches.length === 0) { console.error("Khong tran nao co pageUrl: chay lai 'Lap danh sach' (build-xg-matches) va kiem tra trang giai FotMob."); process.exit(1); }
  }
  if (matches.length === 0) { console.log("Khong co tran moi can lay."); process.exit(0); }
  // Cung mot lan tai trang tran: lay them the phat / pham loi / trong tai cho CCRI (match_card_history).
  const cards: Record<string, unknown>[] = [];
  const styles: Record<string, unknown>[] = [];   // thong ke phong cach tung tran (match_team_stats), cung trang tran
  let noCards = 0;
  const rep = await ingestXg(repo, matches, (id, ref) => fetchSingleMatchDetails(id, ref.pageUrl, (props) => {
    const st = parseFotmobMatchStyle(props);
    if (st && ref.league) styles.push({ fotmob_match_id: String(id), league_code: ref.league, match_date: ref.date, home: ref.home, away: ref.away, home_stats: st.home, away_stats: st.away, raw: st.raw });
    const c = parseFotmobMatchCards(props);
    if (c && ref.league) cards.push({ fotmob_match_id: String(id), league_code: ref.league, match_date: ref.date, home: ref.home, away: ref.away, ...c });
    else if (++noCards <= 3) {   // chan doan: trang tai duoc nhung khong co the phat/pham loi -> in cau truc de chinh parser
      const titles = (props?.content?.stats?.Periods?.All?.stats ?? []).flatMap((g: any) => (g?.stats ?? []).map((it: any) => `${it?.key}|${it?.title}`)).slice(0, 40);
      console.log(`CCRI chan doan: ${ref.league} ${ref.date} ${ref.home}-${ref.away} (${id}) khong co the/pham loi. content: ${Object.keys(props?.content ?? {}).join(",")} | thong ke: ${titles.join("; ") || "(khong co)"}`);
    }
  }));
  console.log(JSON.stringify(rep, null, 2));
  if (styles.length && repo.upsertMatchTeamStats) {
    try { await repo.upsertMatchTeamStats(styles); console.log(`Phong cach: da ghi ${styles.length} tran vao match_team_stats`); }
    catch (x) { console.error(`Phong cach: khong ghi duoc match_team_stats (da tao bang chua?): ${x instanceof Error ? x.message : x}`); }
  }
  if (cards.length && repo.upsertCardHistory) {
    try { await repo.upsertCardHistory(cards); console.log(`CCRI: da ghi ${cards.length} tran vao match_card_history (${cards.filter((c) => c.referee).length} co trong tai)`); }
    catch (x) { console.error(`CCRI: khong ghi duoc match_card_history (da chay nap-co-so-du-lieu de tao bang chua?): ${x instanceof Error ? x.message : x}`); }
  } else console.log("CCRI: khong doc duoc the phat/pham loi tu trang tran nao (xem kiem-tra-xg de biet cau truc that).");
  if (rep.rowsWritten === 0 && cards.length === 0 && rep.requested > 0) { console.error("Khong ghi duoc dong nao (xem skipped/stoppedEarly)."); process.exit(1); }
}
