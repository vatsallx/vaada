#!/usr/bin/env node
// node pipeline/tickers.mjs
// Writes web/data/tickers.json: every equity listed on NSE, from the exchange's own public list.
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../web/data/", import.meta.url));
const csv = execFileSync("curl", ["-sL", "-m", "60", "-A", "said-vs-did/0.1 (personal research tool)", "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"], { maxBuffer: 32 * 1024 * 1024 }).toString();
const lines = csv.trim().split(/\r?\n/);
if (!/^SYMBOL,/.test(lines[0]) || lines.length < 1000) { console.error("NSE list did not come back as expected"); process.exit(1); }
// NSE writes some names in capitals; those are put in title case, short words like "AND" lowered
const title = (name) => (name === name.toUpperCase() ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(And|Of|The|For)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase()) : name);
const short = (name) => title(name.replace(/\s+/g, " ").trim()).replace(/\s+(Limited|Ltd\.?)$/i, "");
const list = lines.slice(1).map((l) => l.split(",")).filter((c) => c[0] && c[1]).map((c) => [c[0].trim(), short(c[1])]).sort((a, b) => a[0].localeCompare(b[0]));
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + "tickers.json", JSON.stringify(list));
console.log(`${list.length} tickers`);
