// API-Football giả lập (dữ liệu tổng hợp, KHÔNG phải phản hồi thật): lịch ngày, kèo theo lô, chi tiết trận (đội hình, sự kiện, thống kê, cầu thủ).
export interface FxDef { id: number; home: string; away: string; date: string; league?: number }
export interface DetailOpts {
  status?: string; gh?: number | null; ga?: number | null; lineups?: boolean; xg?: [number, number] | null;
  events?: { minute: number; team: "home" | "away"; type: "Goal" | "Card"; detail: string; player?: number }[];
  minutesPlayed?: number; formation?: string;
  swapHome?: Record<number, number>; swapAway?: Record<number, number>;   // thay nguoi o vi tri i bang cau thu id khac (mo phong chan thuong luc khoi dong)
}
export interface FakeCfg {
  fixtures: FxDef[];
  books?: Record<number, unknown[]>;        // bookmakers theo id trận (kèo)
  details?: Record<number, DetailOpts>;
  remaining?: string;
  injuries?: Record<number, unknown[]>;       // /injuries theo id tran; khong khai bao thi tra 404 nhu nguon khong ho tro
}
export const bet = (name: string, values: [string, string][]) => ({ name, values: values.map(([value, odd]) => ({ value, odd })) });
export const book1x2 = (name: string, h: string, d: string, a: string) => ({ name, bets: [bet("Match Winner", [["Home", h], ["Draw", d], ["Away", a]])] });
export const bookFull = (name: string, x: [string, string, string], line: number, hOdd: string, aOdd: string) => ({
  name, bets: [
    bet("Match Winner", [["Home", x[0]], ["Draw", x[1]], ["Away", x[2]]]),
    bet("Asian Handicap", [[`Home ${line}`, hOdd], [`Away ${line > 0 ? "-" : "+"}${Math.abs(line)}`, aOdd]]),
    bet("Goals Over/Under", [["Over 2.5", "1.90"], ["Under 2.5", "1.95"]]),
  ],
});

const POS = ["G", "D", "D", "D", "D", "M", "M", "M", "M", "F", "F"];
const GRID = ["1:1", "2:1", "2:2", "2:3", "2:4", "3:1", "3:2", "3:3", "3:4", "4:1", "4:2"];
export const playerId = (side: "home" | "away", i: number) => (side === "home" ? 100 : 200) + i;

export function lineupOf(name: string, side: "home" | "away", formation = "4-4-2", swap?: Record<number, number>) {
  return {
    team: { name }, coach: { name: `Coach ${name}` }, formation,
    startXI: POS.map((pos, i) => ({ player: { id: swap?.[i] ?? playerId(side, i), name: swap?.[i] ? `${name} X${i}` : `${name} P${i}`, number: i + 1, pos, grid: GRID[i] } })),
    substitutes: [11, 12, 13].map((i) => ({ player: { id: playerId(side, i), name: `${name} S${i}`, number: i + 1, pos: i === 11 ? "G" : i === 12 ? "D" : "M", grid: null } })),
  };
}

export function detailOf(fx: FxDef, o: DetailOpts) {
  const st = o.status ?? "NS";
  const ev = (o.events ?? []).map((e) => ({
    time: { elapsed: e.minute, extra: null }, team: { name: e.team === "home" ? fx.home : fx.away },
    player: { id: e.player ?? (e.team === "home" ? 105 : 205), name: "X" }, type: e.type, detail: e.detail,
  }));
  const mins = o.minutesPlayed ?? 90;
  const pl = (name: string, side: "home" | "away") => ({
    team: { name }, players: POS.map((pos, i) => ({ player: { id: playerId(side, i), name: `${name} P${i}` },
      statistics: [{ games: { minutes: mins, position: pos, rating: "7.0", substitute: false }, cards: { yellow: i === 3 ? 1 : 0, red: 0 }, fouls: { committed: i === 3 ? 4 : 1 } }] })),
  });
  return {
    fixture: { id: fx.id, date: fx.date, referee: "Ref A", status: { short: st } }, league: { id: fx.league ?? 39, season: 2026 },
    teams: { home: { name: fx.home }, away: { name: fx.away } }, goals: { home: o.gh ?? null, away: o.ga ?? null },
    events: ev,
    lineups: o.lineups === false ? [] : [lineupOf(fx.home, "home", o.formation, o.swapHome), lineupOf(fx.away, "away", o.formation, o.swapAway)],
    statistics: o.xg === null || o.xg === undefined ? [] : [
      { team: { name: fx.home }, statistics: [{ type: "expected_goals", value: String(o.xg[0]) }, { type: "Fouls", value: 10 }, { type: "Corner Kicks", value: 5 }] },
      { team: { name: fx.away }, statistics: [{ type: "expected_goals", value: String(o.xg[1]) }, { type: "Fouls", value: 12 }, { type: "Corner Kicks", value: 3 }] },
    ],
    players: st === "FT" ? [pl(fx.home, "home"), pl(fx.away, "away")] : [],
  };
}

export function fakeApiFootball(cfg: FakeCfg) {
  const calls = { fixturesOnDate: 0, oddsLeagueDate: 0, oddsOne: 0, details: 0, total: 0 };
  const f: typeof fetch = async (input) => {
    const url = new URL(String(input));
    const q = url.searchParams;
    calls.total++;
    const headers = { "x-ratelimit-requests-remaining": cfg.remaining ?? "80", "x-ratelimit-requests-limit": "100" };
    const ok = (response: unknown[], paging = { current: 1, total: 1 }) => new Response(JSON.stringify({ response, errors: [], paging }), { status: 200, headers });
    if (url.pathname === "/injuries") {
      if (!cfg.injuries) return new Response("not found", { status: 404, headers });
      return ok(cfg.injuries[Number(q.get("fixture"))] ?? []);
    }
    if (url.pathname === "/odds") {
      if (q.get("fixture")) { calls.oddsOne++; const id = Number(q.get("fixture")); return ok(cfg.books?.[id] ? [{ fixture: { id }, bookmakers: cfg.books[id] }] : []); }
      calls.oddsLeagueDate++;
      return ok(cfg.fixtures.filter((x) => cfg.books?.[x.id]).map((x) => ({ fixture: { id: x.id }, bookmakers: cfg.books![x.id] })));
    }
    if (url.pathname === "/fixtures" && q.get("ids")) {
      calls.details++;
      return ok(q.get("ids")!.split("-").map(Number).flatMap((id) => { const fx = cfg.fixtures.find((x) => x.id === id); return fx ? [detailOf(fx, cfg.details?.[id] ?? {})] : []; }));
    }
    if (url.pathname === "/fixtures") {
      calls.fixturesOnDate++;
      return ok(cfg.fixtures.filter((x) => x.date.slice(0, 10) === q.get("date")).map((x) => ({
        fixture: { id: x.id, date: x.date, status: { short: cfg.details?.[x.id]?.status ?? "NS" } }, league: { id: x.league ?? 39, season: 2026 },
        teams: { home: { name: x.home }, away: { name: x.away } }, goals: { home: cfg.details?.[x.id]?.gh ?? null, away: cfg.details?.[x.id]?.ga ?? null } })));
    }
    return new Response("not found", { status: 404, headers });
  };
  return { fetch: f, calls };
}
