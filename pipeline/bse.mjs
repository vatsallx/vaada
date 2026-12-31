// node pipeline/bse.mjs [max]
// Companies listed only on BSE. Screener's sitemap names them by BSE code; each page is read once, slowly, for its name, symbol and numbers.
// Goes to data/bse.json, which tickers.mjs adds to the search. Can be stopped and restarted.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { UA, screenerPage, saveFinancials } from "./financials.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const D = new URL("../data/", import.meta.url), LIST = new URL("bse-codes.json", D), OUT = new URL("bse.json", D);
if (!existsSync(LIST)) {
  const codes = new Set();
  for (const p of ["", "?p=2", "?p=3"]) {
    const xml = await (await fetch(`https://www.screener.in/sitemap-companies.xml${p}`, { headers: UA })).text();
    for (const m of xml.matchAll(/\/company\/(\d{6})\//g)) codes.add(m[1]);
    await sleep(1000);
  }
  writeFileSync(LIST, JSON.stringify([...codes]));
}
const got = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
const main = new Set(JSON.parse(readFileSync(new URL("../web/data/tickers.json", import.meta.url), "utf8")).filter((t) => !t[2]).map((t) => t[0]));
const todo = JSON.parse(readFileSync(LIST, "utf8")).filter((c) => !(c in got)).slice(0, Number(process.argv[2]) || Infinity);
const text = (s) => s.replace(/<[^>]+>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const save = () => writeFileSync(OUT, JSON.stringify(got));
let slow = 0, errors = 0;
for (let i = 0; i < todo.length; i++) {
  const code = todo[i];
  try {
    const page = await screenerPage(code);
    const name = text(page.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] || "").replace(/\s+(Limited|Ltd\.?)$/i, "");
    const sym = decodeURIComponent(page.html.match(/bseindia\.com\/stock-share-price\/[^/"]+\/([^/"]+)\/\d{6}/)?.[1] || "").toUpperCase();
    const quarters = page.html.slice(page.html.indexOf('<section id="quarters"'), page.html.indexOf('<section id="profit-loss"'));
    const last = [...quarters.matchAll(/data-date-key="([\d-]+)"/g)].map((m) => m[1]).sort().at(-1) || "";
    const ticker = /^[A-Z0-9&-]{1,20}$/.test(sym) && !main.has(sym) ? sym : code;
    got[code] = name ? { ticker, name, last } : null;
    if (name && last >= "2025-09-30") saveFinancials(ticker, page);
    slow = 0; errors = 0;
  } catch (e) {
    if (e.status === 403) { console.log(`refused at ${code}, stopping`); break; }
    if (e.status === 429) { if (++slow > 5) { console.log("still too fast after 5 waits, stopping"); break; } await sleep(Math.max(e.after * 1000, 60000 * slow)); i--; continue; }
    if (/^no Screener page/.test(e.message)) got[code] = null;
    else if (++errors > 10) { console.log(`network trouble: ${e.message}`); break; }
  }
  if ((i + 1) % 25 === 0) save();
  if ((i + 1) % 100 === 0) console.log(`${i + 1} of ${todo.length}, ${Object.values(got).filter((c) => c?.last >= "2025-09-30").length} still reporting`);
  await sleep(1700);
}
save();
console.log(`done: ${Object.keys(got).length} read, ${Object.values(got).filter((c) => c?.last >= "2025-09-30").length} still reporting`);
