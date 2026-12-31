#!/usr/bin/env node
// node pipeline/financials.mjs TICKER
// Reads the reported numbers on a company's Screener page (quarterly results, profit and loss,
// balance sheet, cash flow, ratios, shareholding) into data/raw/TICKER/financials.json.
// These are the figures promises are checked against. No share price or valuation is kept.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { RAW } from "./quotes.mjs";
import { screenerPage, parseFinancials } from "./screener.mjs";
export { UA, screenerPage, parseFinancials } from "./screener.mjs";

// Screener files a BSE-only company under its code, not its symbol
export const pageId = (ticker) => JSON.parse(readFileSync(new URL("../web/data/tickers.json", import.meta.url), "utf8")).find((t) => t[0] === ticker)?.[2] || ticker;

export function saveFinancials(ticker, page) {
  const f = parseFinancials(ticker, page);
  mkdirSync(join(RAW, ticker), { recursive: true });
  writeFileSync(join(RAW, ticker, "financials.json"), JSON.stringify(f, null, 1));
  return f;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ticker = process.argv[2];
  if (!ticker) { console.error("usage: financials.mjs TICKER"); process.exit(2); }
  const f = saveFinancials(ticker, await screenerPage(pageId(ticker)));
  console.log(`${ticker} (${f.basis}): ` + Object.entries(f.tables).map(([k, t]) => `${k} ${t.rows.length}x${t.periods.length}`).join(", "));
}
