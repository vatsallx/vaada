// Every quote shown in the product must appear, word for word, in the filed transcript.
// Text from a PDF breaks lines and pages in odd places, so both sides are reduced to
// letters and digits before comparing.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RAW = fileURLToPath(new URL("../data/raw/", import.meta.url));
export const WORK = fileURLToPath(new URL("../data/work/", import.meta.url));

export const squash = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

const cache = new Map();
export function callText(ticker, callId) {
  const key = `${ticker}/${callId}`;
  if (!cache.has(key)) cache.set(key, squash(readFileSync(join(RAW, ticker, `${callId}.txt`), "utf8")));
  return cache.get(key);
}

export function quoteIsReal(ticker, callId, quote) {
  const q = squash(quote || "");
  const text = callText(ticker, callId), at = text.indexOf(q);
  // a short quote counts only if those words are said once in the call, so it cannot point at the wrong moment
  return at >= 0 && (q.length >= 40 || (q.length >= 20 && text.indexOf(q, at + 1) < 0));
}

export function loadManifest(ticker) {
  return JSON.parse(readFileSync(join(RAW, ticker, "manifest.json"), "utf8"));
}

const fin = new Map();
export function loadFinancials(ticker) {
  if (!fin.has(ticker)) {
    let f = null;
    try { f = JSON.parse(readFileSync(join(RAW, ticker, "financials.json"), "utf8")); } catch {}
    fin.set(ticker, f);
  }
  return fin.get(ticker);
}

// A reported number used as evidence must be in the financials file exactly as cited.
export function numberIsReal(ticker, e) {
  const t = loadFinancials(ticker)?.tables?.[e.table];
  if (!t) return false;
  const i = t.periods.indexOf(e.period);
  const row = t.rows.find((r) => r.name === e.row);
  return i >= 0 && Boolean(row) && row.values[i] !== "" && row.values[i] === String(e.value);
}

export const evidenceIsReal = (ticker, e) => (e.table ? numberIsReal(ticker, e) : quoteIsReal(ticker, e.callId, e.quote));

// Every raw promise in every call file must be published, merged or left out with a reason.
export function unaccounted(ticker, verdicts) {
  const seen = new Map();
  const note = (k) => seen.set(k, (seen.get(k) || 0) + 1);
  for (const p of verdicts.promises || []) (p.from || []).forEach(note);
  for (const l of verdicts.leftOut || []) note(l.from);
  const problems = [];
  for (const c of loadManifest(ticker).calls) {
    let file;
    try { file = JSON.parse(readFileSync(join(WORK, ticker, `${c.id}.json`), "utf8")); } catch { problems.push(`${c.id}: no extraction file`); continue; }
    for (const p of file.promises) {
      const k = `${c.id}#${p.n}`;
      if (!seen.has(k)) problems.push(`${k} not accounted for: ${p.claim}`);
      else if (seen.get(k) > 1) problems.push(`${k} accounted for ${seen.get(k)} times`);
    }
  }
  return problems;
}
