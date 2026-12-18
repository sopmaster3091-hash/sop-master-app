import type { EloRow } from "./elo.ts";

const text = (s: string): string => s.replace(/<[^>]+>/g, "").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&").replace(/&apos;/g, "'").trim();

/** Bo cuc moi (2026): moi CLB la mot khoi JSON phang co "Elo", "FedURL" (ma nuoc), "Name". CLB lap lai chi lay lan dau. */
function parseJsonClubs(html: string): EloRow[] {
  const seen = new Map<string, EloRow>();
  for (const [block] of html.matchAll(/\{[^{}]*"FedURL"[^{}]*\}/g)) {
    let c: { Elo?: unknown; FedURL?: unknown; Name?: unknown };
    try { c = JSON.parse(block.replace(/:\s*(NaN|-?Infinity)\b/g, ": null")); } catch { continue; }
    if (typeof c.Elo !== "number" || typeof c.FedURL !== "string" || typeof c.Name !== "string") continue;
    const key = `${c.FedURL}|${c.Name}`;
    if (!seen.has(key)) seen.set(key, [c.FedURL, c.Name.trim(), Math.round(c.Elo)]);
  }
  return [...seen.values()];
}

/** Bang theo tung nuoc (may chu tra cho robot): ten day du o span "Ast"; ma nuoc o co cua dong, khong co thi lay tieu de muc. */
function parseCountryTables(html: string): EloRow[] {
  const out: EloRow[] = [];
  let section = "";
  for (const m of html.matchAll(/accordion-header[^>]*>\s*<a href="(?:[^"]*\/)?([A-Z]{3})"|<tr[^>]*>(.*?)<\/tr>/gs)) {
    if (m[1]) { section = m[1]; continue; }
    const row = m[2], name = /<span class="Ast">(.*?)<\/span>/s.exec(row), elo = /<td class="r">\s*(\d+)\s*<\/td>/.exec(row);
    if (!name || !elo) continue;
    const country = /<a href="(?:[^"]*\/)?([A-Z]{3})">\s*<img/.exec(row)?.[1] ?? section;
    if (country) out.push([country, text(name[1]), Number(elo[1])]);
  }
  return out;
}

/** Bang theo nuoc cat ten o 16 ky tu: lay lai ten day du tu top 100 (JSON) hoac ban Elo cu, chi khi khop dung mot CLB. */
function fullName([country, name, elo]: EloRow, known: EloRow[]): EloRow {
  if (name.length < 15 || known.some((k) => k[0] === country && k[1] === name)) return [country, name, elo];
  const hit = new Set(known.filter((k) => k[0] === country && k[1].startsWith(name)).map((k) => k[1]));
  return [country, hit.size === 1 ? [...hit][0] : name, elo];
}

export function parseRanking(html: string, known: EloRow[] = []): EloRow[] {
  const row = /<tr[^>]*>\s*<td class="l">\s*<a href="(?:https:\/\/clubelo\.com)?\/([A-Z]{3})">.*?<\/a>\s*(?:<small>\s*\d*\s*<\/small>)?\s*<a href="[^"]+">(.*?)<\/a>.*?<td class="r">\s*(\d+)\s*<\/td>/gs;
  const whole: EloRow[] = [...html.matchAll(row)].filter((m) => !m[0].includes('class="Ast"')).map((m) => [m[1], text(m[2]), Number(m[3])]);
  if (whole.length >= 1000) return whole;   // co bang tong: dung luon
  const top = parseJsonClubs(html);
  const clubs = new Map<string, EloRow>();
  for (const c of [...top, ...parseCountryTables(html).map((c) => fullName(c, [...top, ...known]))]) {
    const key = `${c[0]}|${c[1]}`;
    if (!clubs.has(key)) clubs.set(key, c);
  }
  return clubs.size ? [...clubs.values()] : whole;
}

/** Chi xet nhom "User-agent: *": duong dan dai nhat khop thang, Allow thang khi bang nhau. */
export function robotsAllows(robots: string, path: string): boolean {
  let star = false, agentLine = false, best = { len: -1, allow: true };
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { star = (agentLine && star) || v === "*"; agentLine = true; continue; }
    agentLine = false;
    if (!star || (k !== "allow" && k !== "disallow") || !v || !path.startsWith(v.replace(/[*$].*$/, ""))) continue;
    if (v.length > best.len || (v.length === best.len && k === "allow")) best = { len: v.length, allow: k === "allow" };
  }
  return best.allow;
}
