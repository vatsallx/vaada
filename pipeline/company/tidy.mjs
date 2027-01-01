// The filings are big and public, so once a company is published only their text and web address are kept.
// node pipeline/company/tidy.mjs            what would go
// node pipeline/company/tidy.mjs --delete   remove the PDFs of published companies that can be downloaded again
// node pipeline/company/tidy.mjs --back T [ID ...]   download them again
import { readFileSync, existsSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url";
const RAW = fileURLToPath(new URL("../../data/raw/", import.meta.url)), has = (p) => existsSync(p) && statSync(p).size > 0;
const docs = (t) => (has(`${RAW}${t}/docs.json`) ? JSON.parse(readFileSync(`${RAW}${t}/docs.json`, "utf8")) : []), args = process.argv.slice(2);
if (args[0] === "--back") {
  const [, t, ...ids] = args;
  for (const d of docs(t).filter((d) => d.url && (!ids.length || ids.includes(d.id)) && !has(`${RAW}${t}/${d.id}.pdf`))) {
    const r = await fetch(d.url, { headers: { "user-agent": "vaada/0.1" }, signal: AbortSignal.timeout(120000) }), b = Buffer.from(await r.arrayBuffer());
    if (r.ok && b.subarray(0, 1024).includes("%PDF")) { writeFileSync(`${RAW}${t}/${d.id}.pdf`, b); console.log(`${t} ${d.id} back`); } else console.log(`${t} ${d.id} FAILED ${r.status}`);
    await new Promise((r) => setTimeout(r, 700));
  }
} else {
  const ready = new Set(JSON.parse(readFileSync(fileURLToPath(new URL("../../data/next/ready.json", import.meta.url)), "utf8")));
  let n = 0, size = 0; const kept = [];
  for (const t of readdirSync(RAW).filter((t) => ready.has(t))) for (const d of docs(t)) {
    const pdf = `${RAW}${t}/${d.id}.pdf`; if (!has(pdf)) continue;
    if (!/^https?:\/\//.test(d.url || "") || !has(`${RAW}${t}/${d.id}.txt`)) { kept.push(`${t}/${d.id}`); continue; }
    n++; size += statSync(pdf).size; if (args[0] === "--delete") unlinkSync(pdf);
  }
  console.log(`${n} filings, ${(size / 1e9).toFixed(1)} GB ${args[0] === "--delete" ? "deleted" : "can go"}; kept ${kept.length} without text or address: ${kept.slice(0, 8).join(" ")}`);
}
