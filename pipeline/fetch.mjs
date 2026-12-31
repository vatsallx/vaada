#!/usr/bin/env node
// node pipeline/fetch.mjs TICKER [howMany=6]
// Finds a company's earnings call transcripts on its Screener page (which links to the PDFs
// filed with BSE), downloads the newest ones one at a time, turns them into text and writes
// data/raw/TICKER/manifest.json, plus the reported numbers as financials.json. Needs `pdftotext` (brew install poppler) and `tesseract`.
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { RAW } from "./quotes.mjs";
import { pdfText } from "./pages.mjs";
import { screenerPage, saveFinancials, pageId, UA } from "./financials.mjs";

const [ticker, howMany = "6"] = process.argv.slice(2);
if (!/^[A-Z0-9&-]{1,20}$/.test(ticker || "")) { console.error("usage: fetch.mjs TICKER [howMany]"); process.exit(2); }
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// A call held in Jan-Mar reports Q3, Apr-Jun reports Q4, Jul-Sep Q1 of the next fiscal year, Oct-Dec Q2.
function quarterOf(month, year) {
  const q = [3, 3, 3, 4, 4, 4, 1, 1, 1, 2, 2, 2][month];
  const fy = (month >= 6 ? year + 1 : year) % 100;
  return { id: `Q${q}FY${String(fy).padStart(2, "0")}`, label: `Q${q} FY${String(fy).padStart(2, "0")}` };
}

// The call's own date, read from the first pages. Screener only gives the month.
function callDate(txt, month, year) {
  const head = txt.slice(0, 9000);
  const names = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
  const found = [];
  for (const m of head.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(?:of\\s+)?(${names})\\.?[\\s,]+(\\d{4})\\b`, "gi"))) found.push([+m[1], m[2], +m[3]]);
  for (const m of head.matchAll(new RegExp(`\\b(${names})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) found.push([+m[2], m[1], +m[3]]);
  // the call comes after the quarter it reports has ended, and no later than the month Screener files it under
  const latest = Date.UTC(year, month + 1, 0), quarterEnd = Date.UTC(year, month - (month % 3), 0);
  const ok = found.map(([d, mon, y]) => Date.UTC(y, MONTHS.indexOf(mon.slice(0, 3).toLowerCase()), d)).filter((t) => t > quarterEnd && t <= latest).sort((a, b) => a - b);
  // the call's date is printed on every page, so it is the date seen most often; on a tie, the earliest
  const seen = new Map();
  for (const t of ok) seen.set(t, (seen.get(t) || 0) + 1);
  const best = [...seen].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0]?.[0];
  return ok.length ? { date: new Date(best).toISOString().slice(0, 10), exact: true } : { date: `${year}-${String(month + 1).padStart(2, "0")}-01`, exact: false };
}

const screener = await screenerPage(pageId(ticker));
const html = screener.html;
saveFinancials(ticker, screener);
const company = text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] || ticker).replace(/\s+(Ltd|Limited)\.?$/i, "");
const block = html.slice(html.indexOf("Concalls"));
const rows = [];
for (const li of block.split("<li").slice(1)) {
  const when = li.match(/>\s*([A-Z][a-z]{2}) (\d{4})\s*</);
  const link = li.match(/href="([^"]+)"[^>]*>\s*Transcript\s*</);
  if (!when) break;
  if (link) rows.push({ month: MONTHS.indexOf(when[1].toLowerCase()), year: +when[2], url: link[1].replace(/&amp;/g, "&") });
}
if (!rows.length) { console.error(`${ticker}: Screener lists no transcripts`); process.exit(3); }

const dir = join(RAW, ticker);
mkdirSync(dir, { recursive: true });
const calls = [];
// Screener can list more than one document in a quarter (an analyst day next to the results call).
// The results call is the earliest one, so each quarter's documents are tried oldest first,
// and anything that calls itself an analyst or investor day is passed over.
const byQuarter = new Map();
for (const row of rows) { const q = quarterOf(row.month, row.year); if (!byQuarter.has(q.id)) byQuarter.set(q.id, { ...q, rows: [] }); byQuarter.get(q.id).rows.push(row); }
// oldest month first; within a month, Screener's own order
for (const q of byQuarter.values()) q.rows.sort((a, b) => a.year - b.year || a.month - b.month);
const NOT_A_CALL = /\b(analysts?|investors?|capital markets?)['’]?s?\s+(day|meet)\b/i;
for (const { id, label, rows: options } of [...byQuarter.values()].slice(0, +howMany)) {
  const pdf = join(dir, `${id}.pdf`), txt = join(dir, `${id}.txt`);
  for (const row of options) {
    // curl, not fetch: BSE sometimes sends headers that Node refuses to parse
    let file = Buffer.alloc(0);
    try { file = execFileSync("curl", ["-sL", "-m", "60", "-A", UA["user-agent"], row.url], { maxBuffer: 64 * 1024 * 1024 }); } catch {}
    await sleep(1200);
    if (file.subarray(0, 4).toString() !== "%PDF") { console.error(`${id}: not a PDF, skipped`); continue; }
    writeFileSync(pdf, file);
    const scan = pdfText(pdf, txt);
    const body = readFileSync(txt, "utf8");
    if (NOT_A_CALL.test(body.slice(0, 1500))) { console.error(`${id}: ${MONTHS[row.month]} ${row.year} is not a results call, skipped`); rmSync(pdf); rmSync(txt); continue; }
    const pages = body.split("\f").length - 1 || 1;
    const perPage = body.replace(/\s+/g, "").length / pages;
    const when = callDate(body, row.month, row.year);
    const quality = perPage < 300 || scan.lost.length ? "poor" : /\b(moderator|operator)\s*:/i.test(body) ? "clean" : "ok";
    calls.push({ id, quarter: label, callDate: when.date, url: row.url, pdf: `${id}.pdf`, txt: `${id}.txt`, pages, chars: body.length, quality, note: [scan.read.length ? `pages ${scan.read.join(", ")} read from images` : "", scan.lost.length ? `pages ${scan.lost.join(", ")} could not be read` : "", perPage < 300 ? "scanned, little or no text" : "", when.exact ? "" : "day not found, month only"].filter(Boolean).join("; ") });
    console.log(`${id}  ${when.date}  ${pages}p  ${quality}${when.exact ? "" : "  (month only)"}`);
    break;
  }
}
calls.sort((a, b) => a.callDate.localeCompare(b.callDate));
writeFileSync(join(dir, "manifest.json"), JSON.stringify({ ticker, company, exchange: pageId(ticker) === ticker ? "NSE" : "BSE", source: "screener.in, PDFs from bseindia.com", calls }, null, 1));
console.log(`${ticker} (${company}): ${calls.length} calls, ${calls.filter((c) => c.quality === "poor").length} unreadable`);
