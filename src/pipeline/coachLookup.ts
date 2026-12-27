// Ngay nhan viec + quoc tich tu Wikidata (P6087 = dan dat doi nao, P580/P582 = tu/den). Khong chac thi null.
import { sameClub } from "../providers/nameMatch.ts";

export async function wikidataCoach(name: string, club: string, fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<{ since: string | null; nationality: string | null }> {
  const api = async (q: Record<string, string>): Promise<any> => {
    const r = await fetchImpl(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: "json", ...q })}`, { headers: { "user-agent": "SopMaster/1.0 (coach check)" }, signal: AbortSignal.timeout(20000) });
    return r.ok ? r.json() : null;
  };
  const get = async (ids: string[], props: string) => ids.length ? (await api({ action: "wbgetentities", ids: ids.slice(0, 50).join("|"), props, languages: "vi|en" }))?.entities ?? {} : {};
  const none = { since: null, nationality: null };
  try {
    const found = (await api({ action: "wbsearchentities", search: name, language: "en", type: "item", limit: "5" }))?.search ?? [];
    for (const p of Object.values<any>(await get(found.map((x: any) => x.id), "claims"))) {
      const jobs = (p.claims?.P6087 ?? []).filter((s: any) => !s.qualifiers?.P582 && s.mainsnak?.datavalue);
      const teams = await get(jobs.map((s: any) => s.mainsnak.datavalue.value.id), "labels");
      const job = jobs.find((s: any) => { const l = teams[s.mainsnak.datavalue.value.id]?.labels?.en?.value; return l && sameClub(l, club); });
      if (!job) continue;   // khong phai nguoi nay (trung ten) hoac Wikidata chua cap nhat
      const t = job.qualifiers?.P580?.[0]?.datavalue?.value;
      const cid = p.claims?.P27?.at(-1)?.mainsnak?.datavalue?.value?.id;
      const c = cid ? (await get([cid], "labels"))[cid]?.labels : null;
      return { since: t?.precision === 11 ? t.time.slice(1, 11) : null, nationality: c?.vi?.value ?? c?.en?.value ?? null };
    }
    return none;
  } catch { return none; }
}
