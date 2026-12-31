// The public copy of the site, for GitHub Pages: node pipeline/site.mjs
// Only companies already read are in it. Screener's tables stay out, since its terms do not allow showing them publicly.
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from "node:fs";

const WEB = new URL("../web/", import.meta.url), OUT = new URL("../docs/", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(`data/${f}.json`, WEB), "utf8"));
rmSync(OUT, { recursive: true, force: true });
mkdirSync(new URL("data/", OUT), { recursive: true });
for (const f of ["app.js", "card.js", "styles.css", "index.html"]) copyFileSync(new URL(f, WEB), new URL(f, OUT));
copyFileSync(new URL("index.html", WEB), new URL("404.html", OUT)); // anything unknown opens the search
writeFileSync(new URL(".nojekyll", OUT), "");

const put = (f, d) => writeFileSync(new URL(`data/${f}.json`, OUT), JSON.stringify(d));
const index = json("index");
const shell = readFileSync(new URL("index.html", WEB), "utf8");
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
let figures = 0;
for (const { ticker } of index) {
  const { numbers, ...d } = json(ticker);
  for (const p of d.promises) figures += (p.did || []).filter((e) => e.table).length;
  put(ticker, d);
  // GitHub answers /vaada/INFY with INFY.html, so a shared link is a real page with its own title
  const title = esc(d.due ? `${d.company}: ${d.counts.kept} of ${d.due} kept` : `${d.company}: ${d.counts.pending} pending`);
  writeFileSync(new URL(`${encodeURIComponent(ticker)}.html`, OUT), shell.replace("<title>Vaada</title>", `<title>${title}</title>\n<meta property="og:title" content="${title}">\n<meta property="og:site_name" content="Vaada">`));
}
put("index", index);
put("tickers", index.map((c) => [c.ticker, c.company]));
console.log(`${index.length} companies in docs/, ${figures} verdicts still cite a single figure from Screener`);
