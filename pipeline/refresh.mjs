// node pipeline/refresh.mjs [max]
// Re-reads the numbers behind the public site and rewrites only what changed. GitHub runs it every week (.github/workflows/numbers.yml).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { screenerPage, parseFinancials } from "./screener.mjs";
import { short } from "./short.mjs";

const DOCS = new URL("../docs/", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const load = (u) => (existsSync(u) ? JSON.parse(readFileSync(u, "utf8")) : null);
const all = load(new URL("data/tickers.json", DOCS)).slice(0, Number(process.argv[2]) || Infinity);
let changed = 0, read = 0, slow = 0, errors = 0, failed = false;
for (let i = 0; i < all.length; i++) {
  const [t, , code] = all[i], file = encodeURIComponent(t) + ".json";
  try {
    const f = parseFinancials(t, await screenerPage(code || t));
    read++; slow = 0; errors = 0;
    const n = short(f);
    const pageFile = new URL(`data/${file}`, DOCS), page = load(pageFile);
    const own = new URL(`numbers/${file}`, DOCS);
    const was = page ? page.numbers : load(own);
    // a page that suddenly has fewer tables is a bad read, not news
    if (n.tables.length && n.tables.length >= (was?.tables.length || 0) && JSON.stringify([n.basis, n.tables]) !== JSON.stringify([was?.basis, was?.tables])) {
      if (page) writeFileSync(pageFile, JSON.stringify({ ...page, numbers: n })); else writeFileSync(own, JSON.stringify(n));
      changed++;
    }
  } catch (e) {
    if (e.status === 403) { console.log(`refused at ${t}, stopping`); failed = true; break; }
    if (e.status === 429) { if (++slow > 5) { console.log("still too fast after 5 waits, stopping"); failed = true; break; } await sleep(Math.max(e.after * 1000, 60000 * slow)); i--; continue; }
    if (!/^no Screener page/.test(e.message) && ++errors > 10) { console.log(`network trouble: ${e.message}`); failed = true; break; }
  }
  await sleep(1500);
}
console.log(`${read} read, ${changed} changed`);
if (failed) process.exitCode = 1;
