import type { EloRow } from "./elo.ts";

const text = (s: string): string => s.replace(/<[^>]+>/g, "").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&").replace(/&apos;/g, "'").trim();

export function parseRanking(html: string): EloRow[] {
  const row = /<tr[^>]*>\s*<td class="l">\s*<a href="(?:https:\/\/clubelo\.com)?\/([A-Z]{3})">.*?<\/a>\s*(?:<small>\s*\d*\s*<\/small>)?\s*<a href="[^"]+">(.*?)<\/a>.*?<td class="r">\s*(\d+)\s*<\/td>/gs;
  return [...html.matchAll(row)].map((m) => [m[1], text(m[2]), Number(m[3])]);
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
