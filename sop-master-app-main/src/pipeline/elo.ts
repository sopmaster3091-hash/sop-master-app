// Tra diem Elo (ban chup trang https://clubelo.com/Ranking, data/clubelo.json) theo ten CLB cua LiveScore / CSDL.
// Khong doan: ten khong ghep duoc hoac ghep ra nhieu CLB thi tra null. Muon cap nhat Elo thi thay ban chup.
export type EloRow = [country: string, name: string, elo: number];

const STOP = new Set(["fc", "cf", "sc", "fk", "afc", "ac", "as", "sk", "ssc", "club", "cd", "ud", "sv", "vfb", "vfl", "tsg", "rc", "rcd", "ca", "cs", "kf", "pfc", "fsv", "bsc", "ss", "us", "og", "ogc", "bk", "if", "ff", "nk", "hnk", "gnk", "1", "de", "balompie", "calcio"]);
/** Ten LiveScore / CSDL -> ten ClubElo (khi bo dau va bo chu "FC" van khong trung). */
const ALIAS: Record<string, string> = {
  "atletico madrid": "atletico", "athletic bilbao": "athletic club", "manchester city": "man city", "manchester united": "man united",
  "paris saint germain": "FRA:Paris SG", "bayern munich": "bayern munchen", "inter milan": "internazionale", "inter": "internazionale", "wolverhampton wanderers": "wolves",
  "nottingham forest": "forest", "tottenham hotspur": "tottenham", "newcastle united": "newcastle", "west ham united": "west ham", "brighton hove albion": "brighton",
  "borussia dortmund": "dortmund", "bayer leverkusen": "leverkusen", "borussia monchengladbach": "gladbach", "eintracht frankfurt": "frankfurt", "real betis": "betis",
  "celta vigo": "celta", "deportivo alaves": "alaves", "olympique marseille": "marseille", "olympique lyonnais": "lyon",
  "fc copenhagen": "kobenhavn", "copenhagen": "kobenhavn", "kups": "kuopio", "riga": "riga", "universitatea craiova": "craiova", "inter club escaldes": "escaldes",
  "egnatia": "egnatia rrogozhine", "iberia 1999": "iberia 1999", "crvena zvezda": "crvena zvezda", "red star belgrade": "crvena zvezda", "st truiden": "st truiden",
  "club brugge": "brugge", "union saint gilloise": "st gillis", "sporting cp": "sporting", "sporting lisbon": "sporting",
};

/** Chi giu CLB chau Au: tranh trung ten voi CLB Nam My (Barcelona, Liverpool, Everton...). */
const UEFA = new Set("ALB AND ARM AUT AZE BEL BIH BLR BUL CRO CYP CZE DEN ENG ESP EST FAR FRO LVA FIN FRA GEO GER GIB GRE HUN IRL ISL ISR ITA KAZ KOS LAT LIE LTU LUX MAC MDA MKD MLT MNE NED NIR NOR POL POR ROU RUS SCO SMR SRB SUI SVK SVN SWE TUR UKR WAL".split(" "));
Object.assign(ALIAS, {
  "lincoln red imps": "GIB:Lincoln", "leeds united": "leeds", "hull city": "hull", "ipswich town": "ipswich", "coventry city": "coventry",
  "racing santander": "santander", "mainz 05": "mainz", "werder bremen": "werder", "hamburger sv": "hamburg", "fc cologne": "koln", "cologne": "koln",
  "schalke 04": "schalke", "borussia m gladbach": "gladbach", "como 1907": "como", "psv eindhoven": "psv", "shakhtar donetsk": "shakhtar", "slavia prague": "slavia praha",
  "olympiacos": "GRE:Olympiakos", "sparta prague": "sparta praha", "jagiellonia bialystok": "jagiellonia", "ofi crete": "ofi", "nec nijmegen": "nijmegen", "lillestroem": "lillestrom",
  "levski sofia": "levski", "hapoel beer sheva": "beer sheva", "mjaellby": "mjallby", "hajduk split": "hajduk", "pafos": "paphos", "kairat almaty": "kairat", "agf": "aarhus",
  "inter club d escaldes": "AND:Escaldes", "deportivo a coruna": "depor", "aek athens": "aek", "slovan bratislava": "SVK:Slovan", "union st gilloise": "st gillis", "az alkmaar": "az", "fc salzburg": "rb salzburg", "lech poznan": "POL:Lech", "ado den haag": "den haag", "omonia nicosia": "CYP:Omonia",
  "broendby if": "brondby", "soenderjyske": "sonderjyske", "ludogorets razgrad": "BUL:Razgrad", "yverdon": "yverdon sport", "hegelmann litauen": "fc hegelmann",
  "vitoria de guimaraes": "POR:Guimaraes", "sporting charleroi": "BEL:Charleroi", "oud heverlee leuven": "BEL:Leuven", "fortuna sittard": "NED:Sittard", "sk beveren": "BEL:Waasland-Beveren", "fc zurich": "SUI:Zuerich", "grasshopper": "SUI:Grasshoppers", "sarpsborg 08": "NOR:Sarpsborg", "kfum oslo": "NOR:Kfum", "ob": "DEN:Odense", "halmstads bk": "SWE:Halmstad", "oergryte": "SWE:Örgryte", "apollon limassol": "CYP:Apollon Lemesos", "omonia 29 maiou": "CYP:Omonia 29is Maiou", "karmiotissa pano polemidion": "CYP:Karmiotissa Polemidion", "st joseph s": "GIB:St Josephs",
});

const plain = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/gi, "o").replace(/ß/g, "ss").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const core = (s: string): string => plain(s).split(" ").filter((w) => !STOP.has(w)).join(" ");

const COUNTRY: Record<string, string> = Object.fromEntries(("england:ENG,spain:ESP,italy:ITA,germany:GER,france:FRA,netherlands:NED,portugal:POR,turkey:TUR,turkiye:TUR,belgium:BEL,scotland:SCO,denmark:DEN,sweden:SWE,norway:NOR,switzerland:SUI,austria:AUT,greece:GRE,croatia:CRO,serbia:SRB,czech republic:CZE,czechia:CZE,poland:POL,romania:ROU,bulgaria:BUL,cyprus:CYP,israel:ISR,finland:FIN,latvia:LVA,lithuania:LTU,kazakhstan:KAZ,andorra:AND,gibraltar:GIB,albania:ALB,georgia:GEO,hungary:HUN,slovakia:SVK,slovenia:SVN,ukraine:UKR,iceland:ISL,ireland:IRL,northern ireland:NIR,russia:RUS,wales:WAL,estonia:EST,malta:MLT,moldova:MDA,armenia:ARM,azerbaijan:AZE,belarus:BLR,luxembourg:LUX,kosovo:KOS,montenegro:MNE,north macedonia:MKD").split(",").map((x) => x.split(":")));
const DOMESTIC_CUP = /cup|copa|coppa|coupe|pokal|beker|kupa|kupasi|taca|trophy|shield/;
/** Cup trong nuoc: doi ngoai bang thuong o hang duoi, nen ha them mot bac so voi CLB thap nhat cua nuoc do. */
export const LOWER_TIER_STEP = 100;
/** So CLB cua giai cao nhat theo nuoc (xap xi). Elo TB giai cao nhat = TB cua N CLB Elo cao nhat nuoc do trong bang (bang con lan CLB hang duoi). Nuoc khac: 12. */
const TOP_FLIGHT_SIZE: Record<string, number> = {
  ENG: 20, ESP: 20, ITA: 20, GER: 18, FRA: 18, NED: 18, BEL: 16, POR: 18, TUR: 18, SCO: 12, GRE: 14, DEN: 12, NOR: 16, SWE: 16, SUI: 12, AUT: 12, CZE: 16, POL: 18, CRO: 10,
  SRB: 16, UKR: 16, ROU: 16, BUL: 14, CYP: 14, ISR: 14, HUN: 12, SVK: 12, SVN: 10, FIN: 12, IRL: 10, ISL: 12, BIH: 12, KAZ: 14, LUX: 14,
};
const DEFAULT_TOP_SIZE = 12;
/** Ten giai hang duoi theo nuoc (LiveScore ghi "Nuoc Ten giai"): [hang 2, hang 3 tro xuong]. */
const TIERS: Record<string, [RegExp, RegExp?]> = {
  ENG: [/championship/, /league (one|two|1|2)\b|national league/], ESP: [/segunda(?! (b|rfef|federacion))|laliga ?2|la liga 2/, /primera (rfef|federacion)|segunda (b|rfef|federacion)|tercera/],
  ITA: [/serie b/, /serie [cd]\b/], GER: [/2 bundesliga/, /3 liga|regionalliga/], FRA: [/ligue 2/, /national/],
  NED: [/eerste divisie/, /tweede divisie/], POR: [/liga (portugal )?2|segunda liga/, /liga 3/], TUR: [/\b1 lig\b|tff 1/, /\b[23] lig\b|tff [23]/],
  BEL: [/challenger|first division b/, /national/], SCO: [/championship/, /league (one|two|1|2)\b/], DEN: [/1st division|1 division/, /2nd division|2 division/],
  SWE: [/superettan/, /ettan/], NOR: [/obos|1 division/, /2 division/], SUI: [/challenge league/, /promotion league/], AUT: [/2 liga/, /regionalliga/],
};

export class EloTable {
  private byCore = new Map<string, EloRow[]>();
  readonly asOf: string;
  private min = new Map<string, number>();
  private byCountry = new Map<string, number[]>();
  readonly floor: number;
  /** Elo trung binh hang dau cua cac nuoc (dung khi khong biet nuoc cua CLB thieu Elo, vd C3). */
  readonly europeAvg: number;
  constructor(data: { asOf: string; clubs: EloRow[] }) {
    this.asOf = data.asOf;
    const europe = data.clubs.filter((x) => UEFA.has(x[0]));
    for (const [c, , e] of europe) this.min.set(c, Math.min(e, this.min.get(c) ?? e));
    this.floor = europe.length ? Math.min(...europe.map((x) => x[2])) : 1000;
    for (const c of data.clubs.filter((x) => UEFA.has(x[0]))) { const k = core(c[1]); this.byCore.set(k, [...(this.byCore.get(k) ?? []), c]); }
    for (const [c, , e] of europe) this.byCountry.set(c, [...(this.byCountry.get(c) ?? []), e]);
    for (const xs of this.byCountry.values()) xs.sort((a, b) => b - a);
    const tops = [...this.byCountry.keys()].filter((c) => (this.byCountry.get(c)?.length ?? 0) >= 8).map((c) => this.topAvg(c) as number);
    const meanOf = (xs: number[]): number => xs.reduce((t, x) => t + x, 0) / xs.length;
    this.europeAvg = Math.round(tops.length ? meanOf(tops) : europe.length ? meanOf(europe.map((x) => x[2])) : 1000);
  }
  /** Elo trung binh GIAI CAO NHAT cua nuoc = TB cua N CLB Elo cao nhat nuoc do trong bang. Bang co duoi N CLB thi TB cac CLB co. null neu khong co CLB nao. */
  topAvg(country: string): number | null {
    const xs = this.byCountry.get(country);
    if (!xs?.length) return null;
    const top = xs.slice(0, TOP_FLIGHT_SIZE[country] ?? DEFAULT_TOP_SIZE);
    return top.reduce((t, x) => t + x, 0) / top.length;
  }
  /** Elo uoc luong cho CLB KHONG co trong bang: hang 0 = Elo TB giai cao nhat cua nuoc do (C1/C2/C3); hang duoi trong nuoc thi tru LOWER_TIER_STEP (100) moi hang
   *  (H2 = -100, H3 = -200, ...). nation nhan ten nuoc hoac ma nuoc. Khong ro nuoc: TB giai cao nhat cac nuoc. */
  estimateTier(nation: string | null, tier: number): number {
    const comp = plain(nation ?? "");
    const code = Object.keys(COUNTRY).sort((a, b) => b.length - a.length).find((n) => comp === n || comp.startsWith(`${n} `));
    const c = this.byCountry.has(nation ?? "") ? (nation as string) : code ? COUNTRY[code] : undefined;
    return Math.round((c ? this.topAvg(c) ?? this.europeAvg : this.europeAvg) - tier * LOWER_TIER_STEP);
  }
  /** Uoc luong theo ten giai LiveScore: Elo va hang (0 = cung hang voi top, 1 = hang 2 / cup trong nuoc, 2 = hang 3 tro xuong). tier null = khong ro nuoc. */
  estimateFor(competition: string | null): { elo: number; tier: number | null } {
    const comp = plain(competition ?? "");
    const code = Object.keys(COUNTRY).sort((a, b) => b.length - a.length).find((n) => comp === n || comp.startsWith(`${n} `));
    if (!code) return { elo: this.europeAvg, tier: null };
    const [second, third] = TIERS[COUNTRY[code]] ?? [];
    const tier = DOMESTIC_CUP.test(comp) ? 1 : third?.test(comp) ? 2 : second?.test(comp) ? 1 : 0;
    return { elo: this.estimateTier(code, tier), tier };
  }
  private find(name: string): EloRow | null {
    const full = plain(name), k = core(name);
    const alias = ALIAS[full] ?? ALIAS[k];
    const [country, target] = alias?.includes(":") ? alias.split(":") : [null, alias];
    const hit = (this.byCore.get(target ? core(target) : k) ?? []).filter((c) => !country || c[0] === country);
    return hit.length === 1 ? hit[0] : null;
  }
  get(name: string): number | null { return this.find(name)?.[2] ?? null; }
  /** Ma nuoc (ENG, ESP, GRE...) cua CLB theo bang Elo; null neu ten khong ghep duoc. */
  countryOf(name: string): string | null { return this.find(name)?.[0] ?? null; }
  /** Elo uoc luong khi CLB khong co trong bang (xem estimateFor). */
  estimate(competition: string | null): number { return this.estimateFor(competition).elo; }
}
