// Trang duyet he so mo tu link trong mail. GET chi hien nut (trinh quet mail mo link khong lam doi gi), POST moi ghi.
import { coefStore } from "./coefRuns.ts";

const page = (body: string, status = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Duyệt hệ số</title><body style="font:18px sans-serif;padding:24px">${body}`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function handleDuyet(req: Request, env: { SUPABASE_URL?: string; SUPABASE_SERVICE_KEY?: string }, fetchImpl?: typeof fetch): Promise<Response> {
  const u = new URL(req.url), id = Number(u.searchParams.get("id")), t = u.searchParams.get("t") ?? "";
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return page("Thiếu cấu hình Supabase.", 500);
  const store = coefStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, fetchImpl);
  const last = await store.last();
  if (!t || !last || last.id !== id || last.token !== t || last.status !== "cho_duyet") return page("Link không còn hiệu lực (đã xử lý hoặc đã có đề xuất mới hơn).", 404);
  if (req.method === "POST") {
    const ok = (await req.formData()).get("chon") === "ok";
    if (!(await store.decide(id, t, ok, new Date()))) return page("Không ghi được, thử lại.", 409);
    return page(ok ? "Đã duyệt. Hệ số mới được dùng từ lượt chốt kế tiếp." : "Đã từ chối. Giữ hệ số cũ.");
  }
  return page(`<h3>Đề xuất đổi hệ số vắng người</h3><pre style="white-space:pre-wrap;font-size:14px">${esc(last.report ?? "")}</pre>
<form method="post"><button name="chon" value="ok" style="font-size:20px;padding:12px 28px">OK, chỉnh</button> <button name="chon" value="no" style="font-size:20px;padding:12px 28px">Không</button></form>`);
}
