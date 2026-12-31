#!/usr/bin/env node
// node pipeline/build.mjs [TICKER ...]
// Turns data/work/TICKER/verdicts.json into the file the site reads, web/data/TICKER.json.
// Nothing is shown unless it passes every check:
//   - the said quote and every evidence quote are word for word in the transcript
//   - every reported number is in the financials exactly as cited
//   - kept and missed carry evidence
//   - the independent audit (audit.json) confirmed the verdict
// and the build fails if any raw promise is unaccounted for.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { quoteIsReal, evidenceIsReal, loadManifest, loadFinancials, unaccounted, WORK } from "./quotes.mjs";

const OUT = fileURLToPath(new URL("../web/data/", import.meta.url));
const STATUSES = ["kept", "missed", "dropped", "pending"];
mkdirSync(OUT, { recursive: true });

const tickers = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(WORK).filter((t) => existsSync(join(WORK, t, "verdicts.json")));
let failed = false;

for (const ticker of tickers) {
  const manifest = loadManifest(ticker);
  const calls = Object.fromEntries(manifest.calls.map((c) => [c.id, c]));
  const fin = loadFinancials(ticker);
  const verdicts = JSON.parse(readFileSync(join(WORK, ticker, "verdicts.json"), "utf8"));
  const auditFile = join(WORK, ticker, "audit.json");
  if (!existsSync(auditFile)) { failed = true; console.error(`${ticker}: no audit.json, not built`); continue; }
  const audit = Object.fromEntries(JSON.parse(readFileSync(auditFile, "utf8")).results.map((r) => [r.id, r]));
  const gaps = unaccounted(ticker, verdicts);
  if (gaps.length) { failed = true; console.error(`${ticker}: not built\n` + gaps.join("\n")); continue; }

  const refused = [];
  const promises = [];
  for (const p of verdicts.promises) {
    const no = (why) => refused.push(`${ticker} ${p.id}: ${why}`);
    if (!STATUSES.includes(p.status)) { no(`bad status ${p.status}`); continue; }
    // a pending promise makes no claim about the outcome, so it may go unaudited; one the audit rejected still stays out
    if (p.status === "pending" ? audit[p.id]?.verdict === "reject" : audit[p.id]?.verdict !== "confirm") { no(`audit: ${audit[p.id]?.note || "not audited"}`); continue; }
    if (!calls[p.said?.callId] || !quoteIsReal(ticker, p.said.callId, p.said.quote)) { no("said quote not in filing"); continue; }
    const did = p.did || [];
    if (did.some((e) => (e.table ? false : !calls[e.callId]) || !evidenceIsReal(ticker, e))) { no("evidence not in filing"); continue; }
    if ((p.status === "kept" || p.status === "missed") && !did.length) { no(`${p.status} with no evidence`); continue; }
    const stamp = (e) => e.table
      ? { table: fin.tables[e.table].title, row: e.row, period: e.period, value: String(e.value), url: fin.source }
      : { callId: e.callId, quarter: calls[e.callId].quarter, date: calls[e.callId].callDate, url: calls[e.callId].url, quote: e.quote.replace(/\s+/g, " ").trim(), speaker: e.speaker || "", role: e.role || "" };
    promises.push({ id: p.id, claim: p.claim, category: p.category || "other", deadline: p.deadline || "", status: p.status, outcome: p.outcome || "", said: stamp(p.said), did: did.map(stamp) });
  }
  if (refused.length) console.error(refused.join("\n"));
  promises.sort((a, b) => b.said.date.localeCompare(a.said.date) || a.id.localeCompare(b.id));
  const counts = Object.fromEntries(STATUSES.map((s) => [s, promises.filter((p) => p.status === s).length]));
  const dates = manifest.calls.map((c) => c.callDate).sort();
  const page = {
    ticker, company: manifest.company, exchange: manifest.exchange,
    from: manifest.calls[0].quarter, to: manifest.calls.at(-1).quarter, asOf: dates.at(-1), callDates: dates, callCount: manifest.calls.length,
    counts, due: counts.kept + counts.missed + counts.dropped, promises,
    numbers: fin ? { source: fin.source, basis: fin.basis, tables: Object.values(fin.tables) } : null,
  };
  writeFileSync(join(OUT, `${ticker}.json`), JSON.stringify(page));
  console.log(`${ticker}: ${counts.kept} of ${page.due} kept, ${counts.pending} pending, ${refused.length} refused, ${(verdicts.leftOut || []).length} left out`);
}

const skip = new Set(["index.json", "tickers.json"]);
const index = readdirSync(OUT).filter((f) => f.endsWith(".json") && !skip.has(f)).map((f) => {
  const d = JSON.parse(readFileSync(join(OUT, f), "utf8"));
  return { ticker: d.ticker, company: d.company, kept: d.counts.kept, due: d.due };
}).sort((a, b) => a.company.localeCompare(b.company));
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));
process.exit(failed ? 1 : 0);
