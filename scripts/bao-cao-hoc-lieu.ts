// Mail hang ngay sau kiem toan: moi keo du chuan cua ngay bong da vua xong. Ghi hoc-lieu.txt va output send=true.
import { appendFileSync, writeFileSync } from "node:fs";
import { dailyText, loadHocLieu } from "../src/pipeline/hocLieu.ts";

const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
if (!url || !key) throw new Error("thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
// Lui 6 gio: chay 05:30 GMT+7 (22:30 UTC) van la ngay UTC cua cac tran toi qua.
const date = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10).replace(/-/g, "");
const text = dailyText(await loadHocLieu(url, key), date);
if (text) {
  writeFileSync("hoc-lieu.txt", text + "\n");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "send=true\n");
}
console.log(text ?? `${date}: chua co tran nao duoc cham`);
