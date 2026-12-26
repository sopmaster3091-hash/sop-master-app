// Nap lich su doi dau tu CSV cua football-data.co.uk (5 giai + hang duoi). Ham thuan, khong goi mang.
import { mergeH2H } from "./h2h.ts";
import type { H2HItem } from "../providers/types.ts";

/** Ten trong CSV -> club_id. Ghep CHINH XAC, khong ghep gan dung: ten la thi bo qua. */
export const CSV_CLUBS: Record<string, Record<string, string>> = {
  EPL: { "Man City": "manchester-city", "Arsenal": "arsenal", "Brighton": "brighton-hove-albion", "Chelsea": "chelsea", "Liverpool": "liverpool", "Brentford": "brentford", "Leeds": "leeds-united", "Everton": "everton", "Hull": "hull-city", "Ipswich": "ipswich-town", "Newcastle": "newcastle-united", "Aston Villa": "aston-villa", "Man United": "manchester-united", "Crystal Palace": "crystal-palace", "Bournemouth": "afc-bournemouth", "Tottenham": "tottenham-hotspur", "Coventry": "coventry-city", "Fulham": "fulham", "Nott'm Forest": "nottingham-forest", "Sunderland": "sunderland" },
  LALIGA: { "Barcelona": "barcelona", "Ath Madrid": "atletico-madrid", "Real Madrid": "real-madrid", "Betis": "real-betis", "Sociedad": "real-sociedad", "Sevilla": "sevilla", "Alaves": "deportivo-alaves", "Celta": "celta-vigo", "La Coruna": "deportivo-a-coruna", "Osasuna": "osasuna", "Levante": "levante", "Villarreal": "villarreal", "Ath Bilbao": "athletic-club", "Vallecano": "rayo-vallecano", "Getafe": "getafe", "Espanol": "espanyol", "Santander": "racing-santander", "Elche": "elche", "Valencia": "valencia", "Malaga": "malaga" },
  BUNDESLIGA: { "Bayern Munich": "bayern-munich", "Dortmund": "borussia-dortmund", "Freiburg": "freiburg", "Leverkusen": "bayer-leverkusen", "Mainz": "mainz-05", "Elversberg": "elversberg", "RB Leipzig": "rb-leipzig", "Werder Bremen": "werder-bremen", "Hamburg": "hamburger-sv", "Augsburg": "augsburg", "Ein Frankfurt": "eintracht-frankfurt", "FC Koln": "fc-cologne", "Stuttgart": "vfb-stuttgart", "Hoffenheim": "hoffenheim", "Schalke 04": "schalke-04", "Paderborn": "paderborn", "Union Berlin": "union-berlin", "M'gladbach": "borussia-m-gladbach" },
  SERIE_A: { "Inter": "inter", "Lazio": "lazio", "Roma": "as-roma", "Milan": "ac-milan", "Como": "como-1907", "Frosinone": "frosinone", "Cagliari": "cagliari", "Juventus": "juventus", "Napoli": "napoli", "Torino": "torino", "Atalanta": "atalanta", "Lecce": "lecce", "Sassuolo": "sassuolo", "Monza": "monza", "Bologna": "bologna", "Udinese": "udinese", "Genoa": "genoa", "Fiorentina": "fiorentina", "Parma": "parma", "Venezia": "venezia" },
  LIGUE_1: { "Lyon": "lyon", "Paris SG": "paris-saint-germain", "Paris FC": "paris-fc", "Lille": "lille", "Monaco": "as-monaco", "Rennes": "rennes", "Lorient": "lorient", "Lens": "lens", "Marseille": "marseille", "Brest": "brest", "Toulouse": "toulouse", "Auxerre": "auxerre", "Nice": "nice", "Strasbourg": "strasbourg", "Angers": "angers", "Le Mans": "le-mans", "Troyes": "troyes", "Le Havre": "le-havre" },
};
export const CSV_DIVS: Record<string, string[]> = { EPL: ["E0", "E1"], LALIGA: ["SP1", "SP2"], BUNDESLIGA: ["D1", "D2"], SERIE_A: ["I1", "I2"], LIGUE_1: ["F1", "F2"] };
const DIV_NAME: Record<string, string> = { E0: "Premier League", E1: "Championship", SP1: "La Liga", SP2: "Segunda", D1: "Bundesliga", D2: "2. Bundesliga", I1: "Serie A", I2: "Serie B", F1: "Ligue 1", F2: "Ligue 2" };

/** Ma mua "1213".."2627" tu nam bat dau. */
export const seasonCodes = (fromYear: number, toYear: number): string[] =>
  Array.from({ length: toYear - fromYear + 1 }, (_, i) => `${String((fromYear + i) % 100).padStart(2, "0")}${String((fromYear + i + 1) % 100).padStart(2, "0")}`);

/** Them cac tran trong mot file CSV vao bang cap -> lich su. names: club_id -> ten hien thi. */
export function collectCsv(csv: string, league: string, div: string, names: Map<string, string>, into: Map<string, H2HItem[]>): number {
  const [head, ...lines] = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const cols = head.split(",");
  const [iD, iH, iA, iHG, iAG] = ["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG"].map((c) => cols.indexOf(c));
  if ([iD, iH, iA, iHG, iAG].some((i) => i < 0)) throw new Error(`CSV ${div} thieu cot`);
  let n = 0;
  for (const line of lines) {
    const f = line.split(",");
    const home = CSV_CLUBS[league][f[iH]], away = CSV_CLUBS[league][f[iA]];
    const d = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(f[iD] ?? "");
    if (!home || !away || !d || !/^\d+$/.test(f[iHG] ?? "") || !/^\d+$/.test(f[iAG] ?? "")) continue;
    const item: H2HItem = { date: `${d[3].length === 2 ? "20" + d[3] : d[3]}-${d[2]}-${d[1]}`, home: names.get(home) ?? f[iH], away: names.get(away) ?? f[iA], score: `${f[iHG]}-${f[iAG]}`, competition: DIV_NAME[div] };
    const key = [home, away].sort().join("|");
    into.set(key, mergeH2H(into.get(key) ?? [], [item]));
    n++;
  }
  return n;
}
