// Bo dem 100 tran da kiem toan: du khoi moi thi dat output run=true de chay job ct7-backtest.
import { appendFileSync } from "node:fs";
import { BLOCK, coefStore, dueBlock } from "../src/coefRuns.ts";

const e = process.env;
if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) throw new Error("thieu SUPABASE_URL / SUPABASE_SERVICE_KEY");
const store = coefStore(e.SUPABASE_URL, e.SUPABASE_SERVICE_KEY);
const n = await store.audited(), last = (await store.last())?.id ?? 0, due = dueBlock(n, last);
console.log(`Bo dem: ${n} tran da kiem toan, moc tiep theo ${(last + 1) * BLOCK}.`);
if (due && e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, "run=true\n");
