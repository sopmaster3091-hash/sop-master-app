// Ten trong tai tu trang LINEUPS cua tran LiveScore (khoi 'Referee': chu R o avatar, ten, roi ten nuoc). Trang H2H khong co khoi nay.
// Cach 1: JSON __NEXT_DATA__ -> props.pageProps.initialEventData.event, khoa co ten bat dau bang "referee" (bo nhanh headToHead: do la tran cua nguoi khac).
// Cach 2 (du phong, theo mau Python): tim chu "Referee" trong van ban trang roi lay ten ngay sau.
// CHUA kiem chung tren trang that: chay tac vu kiem-tra-trong-tai de xem trang that dat ten trong tai o dau, roi chinh KEY_RE neu can.
const KEY_RE = /^referee/i;
const BAD = new Set(["referee", "referees", "r", "assistant", "var", "official", "officials", "n/a", "tbc", "unknown"]);

const clean = (s: string): string => s.replace(/\s+/g, " ").trim();
const okName = (s: string | null | undefined): s is string => !!s && s.length >= 3 && s.length <= 60 && !BAD.has(s.toLowerCase());

function fromValue(v: unknown): string | null {
  if (typeof v === "string") return okName(clean(v)) ? clean(v) : null;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["name", "fullName", "refereeName", "Nm", "displayName"]) if (typeof o[k] === "string" && okName(clean(o[k] as string))) return clean(o[k] as string);
  }
  return null;
}
function walk(node: unknown, depth = 0): string | null {
  if (!node || typeof node !== "object" || depth > 8) return null;
  if (Array.isArray(node)) { for (const x of node) { const r = walk(x, depth + 1); if (r) return r; } return null; }
  const o = node as Record<string, unknown>;
  for (const [k, v] of Object.entries(o)) if (KEY_RE.test(k)) { const r = fromValue(v); if (r) return r; }
  for (const [k, v] of Object.entries(o)) { if (/^headToHead$/i.test(k)) continue; const r = walk(v, depth + 1); if (r) return r; }
  return null;
}

export function parseRefereeFromHtml(html: string): string | null {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (raw) { try { const ev = JSON.parse(raw)?.props?.pageProps?.initialEventData?.event; const r = walk(ev); if (r) return r; } catch { /* roi xuong cach 2 */ } }
  const noScript = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  // Cach 2a: giu ranh gioi the HTML ("|") de lay dung o chua ten, khong dinh ten nuoc / muc ke tiep. Bo chu R o avatar.
  const seg = clean(noScript.replace(/<[^>]+>/g, "|")).replace(/(\s*\|\s*)+/g, "|");
  const m1 = /\bReferee\b\|(?:R\|)?([A-ZÀ-Ý][^|]{1,40})/u.exec(seg);
  if (m1 && okName(clean(m1[1]))) return clean(m1[1]);
  // Cach 2b: van ban lien (khong co the): "Referee: T. Gerach" (co the dinh ten nuoc phia sau; cardInputsFrom se bot tu cuoi khi ghep).
  const text = clean(noScript.replace(/<[^>]+>/g, " "));
  const m = /\bReferee\b\s*:?\s*(?:R\s+)?((?:[A-Z]\.?\s+)?[A-ZÀ-Ý][\p{L}'’.-]+(?:\s+[A-ZÀ-Ý][\p{L}'’-]+){0,2})/u.exec(text);
  return m && okName(clean(m[1])) ? clean(m[1]) : null;
}

/** Cho tac vu kiem-tra-trong-tai: moi duong dan JSON co khoa chua "referee" (ke ca nhanh headToHead) de nhin trang that dat o dau. */
export function refereePaths(html: string): { path: string; value: unknown }[] {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  const out: { path: string; value: unknown }[] = [];
  if (!raw) return out;
  const go = (n: unknown, p: string, d: number) => {
    if (!n || typeof n !== "object" || d > 12 || out.length >= 30) return;
    for (const [k, v] of Object.entries(n as Record<string, unknown>)) {
      const q = Array.isArray(n) ? `${p}[${k}]` : `${p}.${k}`;
      if (/referee/i.test(k)) out.push({ path: q, value: typeof v === "object" ? JSON.stringify(v).slice(0, 120) : v });
      go(v, q, d + 1);
    }
  };
  try { go(JSON.parse(raw), "$", 0); } catch { /* khong phai JSON */ }
  return out;
}
