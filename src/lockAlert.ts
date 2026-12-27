// Noi dung mail bao khoa he thong. Thuan tinh toan.
export interface FlagRow { flag: string; reason: string | null; set_at: string | null; details: Record<string, unknown> | null }

const UNLOCK: Record<string, string> = { E17_LOCK: "mo-khoa-e17" };

export function lockMail(flags: FlagRow[]): string {
  const vn = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ") + " (gio VN)" : "khong ro");
  return flags.map((f) => [
    `HE THONG DANG BI KHOA: ${f.flag}`,
    `Luc khoa: ${vn(f.set_at)}`,
    `Ly do: ${f.reason ?? "khong ghi"}`,
    `Chi tiet: ${JSON.stringify(f.details ?? {})}`,
    "Anh huong: GD3 khong phat tin hieu moi cho den khi mo khoa.",
    `Cach go: kiem tra bang error_events, sau do Actions -> SOP Master van hanh -> ${UNLOCK[f.flag] ?? "xem system_flags"}.`,
  ].join("\n")).join("\n\n") + "\n";
}

export interface ErrorRow { error_code: string; stage: string | null; match_id: string | null; occurred_at: string; details: unknown }
/** Gop loi moi theo (ma, buoc) de mot mail khong dai vo han. */
export function errorMail(rows: ErrorRow[]): string {
  const g = new Map<string, ErrorRow[]>();
  for (const r of rows) { const k = `${r.error_code} (${r.stage ?? "?"})`; g.set(k, [...(g.get(k) ?? []), r]); }
  return `LOI HE THONG MOI: ${rows.length}\n` + [...g].map(([k, a]) => { const l = a[a.length - 1]; // canh bao thua: in nguyen tung dong, moi lan bao deu giu lai
    if (l.error_code === "CANH-BAO") return `CANH BAO THUA (khong khoa):\n` + a.map((r) => String((r.details as { text?: string } | null)?.text ?? "")).join("\n").slice(0, 4000);
    return `- ${k}: ${a.length} lan, gan nhat ${l.match_id ?? ""} ${JSON.stringify(l.details ?? {}).slice(0, 300)}`; }).join("\n") + "\n";
}
