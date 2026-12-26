// Ghep ten CLB cua nha cung cap voi club_id chuan. Khong doan: mo ho thi tra null va ghi vao team_aliases_pending.
export interface ClubRef { club_id: string; club_name: string; competition_tags: string[] }

const STOP = new Set([
  "fc", "cf", "afc", "sc", "ac", "as", "ssc", "ss", "us", "cd", "ud", "rc", "rcd", "ca", "sd", "sv", "vfb", "vfl", "tsg", "fsv",
  "acf", "bc", "cfc", "kv", "sk", "fk", "gnk", "ogc", "aj", "es", "sco", "club", "de", "la", "del", "the", "of", "calcio",
  "futbol", "balompie", "sad", "a", "1", "04", "05", "07", "29", "1899", "1901", "1907", "1909", "1913", "1846", "losc",
]);

/** Token qua chung chung: chi mot minh no khong du de nhan ra CLB. */
const GENERIC = new Set(["real", "sporting", "united", "city", "athletic", "atletico", "inter", "dinamo", "olympique", "racing", "deportivo", "borussia", "sporting", "town", "rovers", "wanderers"]);

const CHAR_MAP: Record<string, string> = { "ø": "o", "ß": "ss", "æ": "ae", "đ": "d", "ł": "l", "œ": "oe" };

const MEMO = new Map<string, string[]>();
export function normalizeName(name: string): string[] {
  const hit = MEMO.get(name);
  if (hit) return hit;
  const out = normalizeNameUncached(name);
  MEMO.set(name, out);
  return out;
}

function normalizeNameUncached(name: string): string[] {
  const base = name
    .toLowerCase()
    .replace(/[øßæđłœ]/g, (c) => CHAR_MAP[c])
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return base.split(" ").filter((t) => t && !STOP.has(t));
}

/** Bi danh co ban cho cac ten khac han ten chuan (khoa = ten da chuan hoa, gia tri = club_id). */
export const BASE_ALIASES: Record<string, string> = {
  "koln": "fc-cologne",
  "borussia monchengladbach": "borussia-m-gladbach",
  "bayern munchen": "bayern-munich",
  "internazionale milano": "inter",
  "olympique lyonnais": "lyon",
  "stade rennais": "rennes",
  "stade brestois": "brest",
  "man united": "manchester-united",
  "manchester utd": "manchester-united",
  "man city": "manchester-city",
  "sporting clube portugal": "sporting-cp",
  "slavia praha": "slavia-prague",
  "sparta praha": "sparta-prague",
  "red star belgrade": "fk-crvena-zvezda",
  "olympiakos piraeus": "olympiacos",
  "paris saint germain": "paris-saint-germain",
  "atletico de madrid": "atletico-madrid",
};

export class ClubMatcher {
  private byId = new Map<string, ClubRef>();
  private exact = new Map<string, string>(); // chuoi token da chuan hoa -> club_id
  private clubs: ClubRef[];
  private aliases: Record<string, string>;
  constructor(clubs: ClubRef[], aliases: Record<string, string> = {}) {
    this.clubs = clubs;
    this.aliases = aliases;
    for (const c of clubs) {
      this.byId.set(c.club_id, c);
      this.exact.set(normalizeName(c.club_name).join(" "), c.club_id);
    }
    // Bang team_aliases (Supabase) co the ghi ten tho ("RCD Espanyol de Barcelona"): chuan hoa khoa giong ten nha cung cap truoc khi tra.
    const fromDb: Record<string, string> = {};
    for (const [k, v] of Object.entries(aliases)) fromDb[normalizeName(k).join(" ")] = v;
    this.aliases = { ...BASE_ALIASES, ...fromDb };
  }

  /** leagueCode dung de thu hep ung vien (competition_tags chua ma giai). */
  private cache = new Map<string, string | null>();

  match(providerName: string, leagueCode?: string): string | null {
    const k = `${leagueCode ?? ""}|${providerName}`;
    const hit = this.cache.get(k);
    if (hit !== undefined) return hit;
    const r = this.matchUncached(providerName, leagueCode);
    this.cache.set(k, r);
    return r;
  }

  private matchUncached(providerName: string, leagueCode?: string): string | null {
    const toks = normalizeName(providerName);
    if (toks.length === 0) return null;
    const key = toks.join(" ");
    const alias = this.aliases[key];
    if (alias && this.byId.has(alias)) return alias;
    const eq = this.exact.get(key);
    if (eq) return eq;
    const pool = this.clubs.filter((c) => !leagueCode || c.competition_tags.includes(leagueCode));
    const set = new Set(toks);
    const hits = pool.filter((c) => {
      const ct = normalizeName(c.club_name);
      if (ct.length === 0) return false;
      const cs = new Set(ct);
      // KHONG doan: ten nguon thua token so voi ten chuan (vd "Barcelona B", "Real Madrid Castilla", "Chelsea Women", "Paris Zorro") la doi khac => khong ghep.
      // Ten hop le khac ten chuan (Man City, Olympique Lyonnais, ...) di qua bang team_aliases (supabase/migrations/...team_aliases_sources.sql).
      const oursInTheirs = ct.every((t) => set.has(t)) && ct.some((t) => t.length >= 4) && toks.every((t) => cs.has(t));
      const theirsInOurs = toks.every((t) => cs.has(t)) && toks.some((t) => t.length >= 3 && !GENERIC.has(t));
      return oursInTheirs || theirsInOurs;
    });
    return hits.length === 1 ? hits[0].club_id : null;
  }
}
