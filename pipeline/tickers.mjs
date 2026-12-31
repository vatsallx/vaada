#!/usr/bin/env node
// node pipeline/tickers.mjs
// Writes web/data/tickers.json: every equity listed on NSE, main board and SME, from the exchange's own public list.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../web/data/", import.meta.url));
const UA = "vaada/0.1";
const get = (path, min) => {
  const lines = execFileSync("curl", ["-sL", "-m", "60", "-A", UA, `https://nsearchives.nseindia.com/${path}`], { maxBuffer: 32 * 1024 * 1024 }).toString().trim().split(/\r?\n/);
  if (!/^SYMBOL,/.test(lines[0]) || lines.length < min) { console.error(`NSE list did not come back as expected: ${path}`); process.exit(1); }
  return lines.slice(1).map((l) => l.split(","));
};
// the main board, then the small-company (SME) board
const rows = [...get("content/equities/EQUITY_L.csv", 1000), ...get("emerge/corporates/content/SME_EQUITY_L.csv", 100)];
// NSE writes some names in capitals; those are put in title case, short words like "AND" lowered
const title = (name) => (name === name.toUpperCase() ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(And|Of|The|For)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase()) : name);
const short = (name) => title(name.replace(/\s+/g, " ").trim()).replace(/\s+(Limited|Ltd\.?)$/i, "");
const list = [...new Map(rows.filter((c) => c[0] && c[1]).reverse().map((c) => [c[0].trim(), short(c[1])]))].sort((a, b) => a[0].localeCompare(b[0]));
// companies only on BSE, read by bse.mjs, if they have reported in the last year or so. Entry: [symbol, name, BSE code]
const BSE = new URL("../data/bse.json", import.meta.url);
if (existsSync(BSE)) {
  const have = new Set(list.map((t) => t[0]));
  for (const [code, c] of Object.entries(JSON.parse(readFileSync(BSE, "utf8")))) if (c && c.last >= "2025-09-30" && !have.has(c.ticker)) { have.add(c.ticker); list.push([c.ticker, c.name, code]); }
}
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + "tickers.json", JSON.stringify(list));
console.log(`${list.length} tickers`);
