// Thu keo the: lay ca keo chap the va Tai/Xiu the. The Odds API truoc; thieu loai nao thi sang OddsPapi tim bu.
const OA = "https://api.the-odds-api.com/v4/sports";
const OP = "https://api.oddspapi.io/v4";
const SPORT = process.env.SPORT_KEY || "soccer_epl";
const TOURNAMENT = process.env.ODDSPAPI_TOURNAMENT || "17"; // 17 = Ngoai hang Anh
const norm = (s) => String(s).toLowerCase().replace(/\b(fc|afc|cf)\b|[^a-z]/g, "");
const same = (a, b) => norm(a).includes(norm(b)) || norm(b).includes(norm(a));

async function get(url, label) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${label}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  const left = r.headers.get("x-requests-remaining");
  if (left) console.log(`(The Odds API con ${left} credit)`);
  return r.json();
}

async function theOddsApi() {
  const key = process.env.ODDS_API_KEY;
  if (!key) throw new Error("thieu ODDS_API_KEY");
  const events = await get(`${OA}/${SPORT}/events?apiKey=${key}`, "events"); // khong ton credit
  const ev = events.filter((e) => Date.parse(e.commence_time) > Date.now())
    .sort((a, b) => a.commence_time.localeCompare(b.commence_time))[0];
  if (!ev) throw new Error("khong co tran sap da");
  console.log(`Tran: ${ev.home_team} v ${ev.away_team} (${ev.commence_time})`);
  const data = await get(`${OA}/${SPORT}/events/${ev.id}/odds?apiKey=${key}&regions=uk,eu&oddsFormat=decimal&markets=alternate_spreads_cards,alternate_totals_cards`, "odds");
  const rows = [];
  for (const b of data.bookmakers ?? []) for (const m of b.markets ?? []) for (const o of m.outcomes ?? [])
    rows.push({ type: m.key.includes("spreads") ? "chap" : "tx", book: b.title, pick: o.name, line: o.point, price: o.price });
  return { ev, rows };
}

async function oddsPapi(ev) {
  const key = process.env.ODDSPAPI_KEY;
  if (!key) throw new Error("thieu ODDSPAPI_KEY");
  const call = async (path) => {
    const out = await get(`${OP}/${path}${path.includes("?") ? "&" : "?"}apiKey=${key}`, `OddsPapi ${path.split("?")[0]}`);
    await new Promise((s) => setTimeout(s, 1500));
    return out;
  };
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  const from = ev ? Date.parse(ev.commence_time) : Date.now();
  const fixtures = await call(`fixtures?sportId=10&tournamentId=${TOURNAMENT}&from=${day(from)}&to=${day(from + 7 * 864e5)}`);
  const fx = fixtures.filter((f) => f.hasOdds && Date.parse(f.startTime) > Date.now()
      && (!ev || (same(f.participant1Name, ev.home_team) && same(f.participant2Name, ev.away_team))))
    .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  if (!fx) throw new Error("OddsPapi: khong tim thay tran (kiem tra ten doi)");
  console.log(`OddsPapi tran: ${fx.participant1Name} v ${fx.participant2Name}`);
  const defs = new Map((await call("markets?sportId=10"))
    .filter((m) => /card|booking/i.test(m.marketName) && !/half|1st|2nd|player|team|corner/i.test(m.marketName))
    .map((m) => [String(m.marketId), m]));
  const board = await call(`odds?fixtureId=${fx.fixtureId}`);
  const rows = [];
  for (const [book, b] of Object.entries(board.bookmakerOdds ?? {})) for (const [id, m] of Object.entries(b.markets ?? {})) {
    const def = defs.get(id);
    if (!def) continue;
    for (const [oid, o] of Object.entries(m.outcomes ?? {})) {
      const p = o.players?.["0"];
      if (!p?.price || p.active === false) continue;
      const type = /handicap|spread/i.test(def.marketName) ? "chap" : /total|over/i.test(def.marketName) ? "tx" : "khac";
      const pick = def.outcomes?.find((x) => String(x.outcomeId) === oid)?.outcomeName ?? oid;
      rows.push({ type, book, market: def.marketName, pick, line: def.handicap, price: p.price });
    }
  }
  return rows;
}

const TYPES = { chap: "CHAP the", tx: "TAI/XIU the" };
const have = new Set();
function report(source, rows) {
  for (const type of Object.keys(TYPES)) {
    const picked = rows.filter((r) => r.type === type);
    if (have.has(type) || !picked.length) continue;
    have.add(type);
    console.log(`\n=== ${source}: keo ${TYPES[type]} - ${new Set(picked.map((r) => r.book)).size} nha cai, ${picked.length} gia ===`);
    console.table(picked.slice(0, 40));
  }
}
const missing = () => Object.keys(TYPES).filter((t) => !have.has(t)).map((t) => TYPES[t]).join(", ");

let ev;
try { const r = await theOddsApi(); ev = r.ev; report("The Odds API", r.rows); }
catch (e) { console.log(`The Odds API loi: ${e.message}`); }
if (missing()) {
  console.log(`Con thieu: ${missing()} -> sang OddsPapi`);
  try { report("OddsPapi", await oddsPapi(ev)); }
  catch (e) { console.log(e.message); if (!have.size) process.exitCode = 1; }
}
console.log(missing() ? `\nKET QUA: thieu ${missing()}` : "\nKET QUA: du 2 keo the");
