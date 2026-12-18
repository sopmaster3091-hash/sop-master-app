// Tra diem Elo (ban chup trang https://clubelo.com/Ranking, data/clubelo.json) theo ten CLB cua LiveScore / CSDL.
// Khong doan: ten khong ghep duoc hoac ghep ra nhieu CLB thi tra null. Muon cap nhat Elo thi thay ban chup.
export type EloRow = [country: string, name: string, elo: number];

const STOP = new Set(["fc", "cf", "sc", "fk", "afc", "ac", "as", "sk", "ssc", "club", "cd", "ud", "sv", "vfb", "vfl", "tsg", "rc", "rcd", "ca", "cs", "kf", "pfc", "fsv", "bsc", "ss", "us", "og", "ogc", "bk", "if", "ff", "nk", "hnk", "gnk", "1", "de", "balompie", "calcio"]);
/** Ten LiveScore / CSDL -> ten ClubElo (khi bo dau va bo chu "FC" van khong trung). */
const ALIAS: Record<string, string> = {
  "atletico madrid": "atletico", "athletic bilbao": "athletic club", "manchester city": "man city", "manchester united": "man united",
  "paris saint germain": "paris", "bayern munich": "bayern munchen", "inter milan": "internazionale", "inter": "internazionale", "wolverhampton wanderers": "wolves",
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
  readonly floor: number;
  constructor(data: { asOf: string; clubs: EloRow[] }) {
    this.asOf = data.asOf;
    const europe = data.clubs.filter((x) => UEFA.has(x[0]));
    for (const [c, , e] of europe) this.min.set(c, Math.min(e, this.min.get(c) ?? e));
    this.floor = europe.length ? Math.min(...europe.map((x) => x[2])) : 1000;
    for (const c of data.clubs.filter((x) => UEFA.has(x[0]))) { const k = core(c[1]); this.byCore.set(k, [...(this.byCore.get(k) ?? []), c]); }
  }
  get(name: string): number | null {
    const full = plain(name), k = core(name);
    const alias = ALIAS[full] ?? ALIAS[k];
    const [country, target] = alias?.includes(":") ? alias.split(":") : [null, alias];
    const hit = (this.byCore.get(target ? core(target) : k) ?? []).filter((c) => !country || c[0] === country);
    return hit.length === 1 ? hit[0][2] : null;
  }
  /** Uoc luong khi khong co Elo: H1 = thap nhat cua nuoc; H2 ha mot bac, H3 tro xuong ha hai bac; cup trong nuoc ha mot bac; khong ro nuoc thi thap nhat ca bang. */
  estimate(competition: string | null): number {
    const comp = plain(competition ?? "");
    const code = Object.keys(COUNTRY).sort((a, b) => b.length - a.length).find((n) => comp === n || comp.startsWith(`${n} `));
    const own = code ? this.min.get(COUNTRY[code]) : undefined;
    if (own === undefined) return this.floor;
    if (DOMESTIC_CUP.test(comp)) return own - LOWER_TIER_STEP;
    const [second, third] = TIERS[COUNTRY[code!]] ?? [];
    const steps = third?.test(comp) ? 2 : second?.test(comp) ? 1 : 0;
    return own - steps * LOWER_TIER_STEP;
  }
}
