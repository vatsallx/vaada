#!/usr/bin/env node
// node pipeline/verify.mjs TICKER file.json
// Checks a call file or a verdicts file against the filings: every quote must be in the
// transcript word for word, every reported number must be in the financials exactly as cited,
// and in a verdicts file every raw promise must be accounted for exactly once.
// Exit code 1 and a list of the problems if anything fails.
import { readFileSync } from "node:fs";
import { quoteIsReal, numberIsReal, loadManifest, unaccounted } from "./quotes.mjs";

const [ticker, file] = process.argv.slice(2);
if (!ticker || !file) { console.error("usage: verify.mjs TICKER file.json"); process.exit(2); }
const ids = new Set(loadManifest(ticker).calls.map((c) => c.id));
const data = JSON.parse(readFileSync(file, "utf8"));
const bad = [];
let n = 0;
const quote = (where, callId, q) => {
  n++;
  if (!ids.has(callId)) bad.push(`${where}: unknown call "${callId}"`);
  else if (!quoteIsReal(ticker, callId, q)) bad.push(`${where}: quote not found in ${callId}: "${String(q).slice(0, 90)}..."`);
};
if (Array.isArray(data.promises) && data.callId) {
  data.promises.forEach((p, i) => { quote(`promise ${p.n ?? i + 1}`, data.callId, p.quote); if (p.n !== i + 1) bad.push(`promise at position ${i + 1} has n=${p.n}`); });
  (data.facts || []).forEach((f, i) => quote(`fact ${i + 1}`, data.callId, f.quote));
} else if (Array.isArray(data.promises)) {
  for (const p of data.promises) {
    quote(`${p.id} said`, p.said?.callId, p.said?.quote);
    (p.did || []).forEach((e, i) => {
      if (e.table) { n++; if (!numberIsReal(ticker, e)) bad.push(`${p.id} did ${i + 1}: ${e.table} / ${e.row} / ${e.period} is not "${e.value}" in financials.json`); }
      else quote(`${p.id} did ${i + 1}`, e.callId, e.quote);
    });
    if ((p.status === "kept" || p.status === "missed") && !(p.did || []).length) bad.push(`${p.id}: ${p.status} with no evidence`);
    if ((p.status === "dropped" || p.status === "pending") && (p.did || []).length) bad.push(`${p.id}: ${p.status} should carry no evidence`);
  }
  bad.push(...unaccounted(ticker, data));
} else { console.error("not a call file or a verdicts file"); process.exit(2); }
if (bad.length) { console.error(bad.join("\n")); console.error(`\n${bad.length} problems`); process.exit(1); }
console.log(`${n} quotes and numbers checked, all found in the filings`);
