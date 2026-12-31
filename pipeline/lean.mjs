#!/usr/bin/env node
// node pipeline/lean.mjs TICKER [CALLID]
// Cuts a transcript down to the passages that could hold a promise, with plain code, so the
// model reads a fraction of the text. A sentence is kept when it looks forward ("will",
// "expect", "target", "by FY27") and carries a number or a period; its neighbours come along
// for context. Words are never changed, so every quote still checks against the full transcript.
// Writes data/work/TICKER/CALLID.lean.txt.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { RAW, WORK, loadManifest } from "./quotes.mjs";

const FORWARD = /\b(will|we['’]ll|won['’]t|shall|expect\w*|target\w*|guidance|guid(e|ed|ing)|plan(s|ned|ning)?|aim\w*|aspir\w*|intend\w*|going to|should|would|on[- ]track|here to stay|visibility|in the process of|we are (now )?(working|developing|building|adding|opening|launching|setting)|yet to|commit\w*|confident|outlook|looking at|look(ing)? forward|hope\w*|anticipat\w*|by (the )?(end|fy|march|june|september|december|q[1-4]|next|20\d\d)|next (year|quarter|fiscal|financial|two|three|few|\d)|coming (year|quarter|months)|going forward|in the (next|coming)|over the next|roadmap|pipeline|upcoming|soon|maintain\w*|sustain\w*|continue to)\b/i;
const ANCHOR = /\d|\b(quarter|year|month|half|H[12]|Q[1-4]|FY|crore|lakh|million|billion|percent|margin|double|triple|store|showroom|plant|capacity|debt|dividend|buyback|hire|hike)\b/i;
const SKIP = /^(moderator|operator)$/i;

export function lean(txt) {
  // speaker turns: "Name:" at the start of a line opens one
  // or a line holding nothing but a name, after a blank line
  const turns = [{ who: "", text: "" }];
  let blank = true;
  for (const raw of txt.replace(/\f/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { blank = true; continue; }
    const m = line.match(/^([A-Z][A-Za-z.'’\- ]{1,48}?)\s*[:–]\s+(.*)$/);
    if (m && m[1].split(" ").length <= 6) turns.push({ who: m[1].trim(), text: m[2] });
    else if (blank && /^([A-Z][a-zA-Z.'’\-]+ ){0,3}[A-Z][a-zA-Z.'’\-]+$/.test(line) && line.length <= 40) turns.push({ who: line, text: "" });
    else turns.at(-1).text += " " + line;
    blank = false;
  }
  const out = [];
  let total = 0, kept = 0;
  for (const t of turns) {
    const sentences = t.text.replace(/\s+/g, " ").split(/(?<=[.?!])\s+(?=[A-Z"“(])/);
    total += sentences.length;
    if (SKIP.test(t.who)) continue;
    const keep = new Set();
    sentences.forEach((s, i) => { if (FORWARD.test(s) && ANCHOR.test(s)) [i - 2, i - 1, i, i + 1].forEach((j) => j >= 0 && j < sentences.length && keep.add(j)); });
    if (!keep.size) continue;
    kept += keep.size;
    // runs of neighbouring sentences stay together; a gap is marked
    const idx = [...keep].sort((a, b) => a - b);
    let block = "";
    idx.forEach((i, n) => { block += (n && i !== idx[n - 1] + 1 ? "\n[...]\n" : n ? " " : "") + sentences[i]; });
    out.push(`## ${t.who || "Speaker not marked"}\n${block}`);
  }
  return { text: out.join("\n\n") + "\n", total, kept };
}

export function writeLean(ticker, id) {
  const src = readFileSync(join(RAW, ticker, `${id}.txt`), "utf8");
  const r = lean(src);
  mkdirSync(join(WORK, ticker), { recursive: true });
  writeFileSync(join(WORK, ticker, `${id}.lean.txt`), r.text);
  return { ...r, from: src.length, to: r.text.length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ticker, only] = process.argv.slice(2);
  if (!ticker) { console.error("usage: lean.mjs TICKER [CALLID]"); process.exit(2); }
  for (const c of loadManifest(ticker).calls) {
    if (only && c.id !== only) continue;
    const r = writeLean(ticker, c.id);
    console.log(`${c.id}: ${r.from} -> ${r.to} chars (${Math.round((100 * r.to) / r.from)}%), ${r.kept} of ${r.total} sentences`);
  }
}
