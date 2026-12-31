// node pipeline/crawl.mjs [max]
// Reads the numbers of every listed company from Screener, one page at a time with a pause between.
// Skips the ones already saved, so it can be stopped and started. If Screener asks it to slow down it waits; if refused, it stops.
import { existsSync, readFileSync, appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { RAW } from "./quotes.mjs";
import { screenerPage, saveFinancials, pageId } from "./financials.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const max = Number(process.argv[2]) || Infinity;
const NONE = join(RAW, "no-numbers.txt"); // tickers Screener has no figures for
const none = new Set(existsSync(NONE) ? readFileSync(NONE, "utf8").split("\n") : []);
const all = JSON.parse(readFileSync(new URL("../web/data/tickers.json", import.meta.url), "utf8")).map((t) => t[0]);
const todo = all.filter((t) => !none.has(t) && !existsSync(join(RAW, t, "financials.json"))).slice(0, max);
mkdirSync(RAW, { recursive: true });
let saved = 0, slow = 0, errors = 0;
for (let i = 0; i < todo.length; i++) {
  const t = todo[i];
  try { saveFinancials(t, await screenerPage(pageId(t))); saved++; slow = 0; errors = 0; }
  catch (e) {
    if (e.status === 403) { console.log(`refused at ${t}, stopping`); break; }
    if (e.status === 429) { if (++slow > 5) { console.log("still too fast after 5 waits, stopping"); break; } await sleep(Math.max(e.after * 1000, 60000 * slow)); i--; continue; }
    if (/^no Screener page/.test(e.message)) appendFileSync(NONE, t + "\n");
    else if (++errors > 10) { console.log(`network trouble: ${e.message}`); break; }
  }
  if ((i + 1) % 100 === 0) console.log(`${i + 1} of ${todo.length}, ${saved} saved`);
  await sleep(1500);
}
console.log(`done: ${saved} saved of ${todo.length}`);
