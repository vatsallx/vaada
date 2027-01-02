// The public copy of the site, for GitHub Pages: node pipeline/site.mjs
// Every listed company can be searched. The ones already read have a page; the rest show the numbers crawl.mjs has saved.
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { short } from "./short.mjs";
import { writeAll } from "./all.mjs";

// reads a company from Screener when a visitor opens it (worker/)
const LIVE = "https://vaada.callscreen-eaf1.workers.dev";
const WEB = new URL("../web/", import.meta.url), OUT = new URL("../docs/", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(`data/${f}.json`, WEB), "utf8"));
const load = (u) => (existsSync(u) ? JSON.parse(readFileSync(u, "utf8")) : null);
// GitHub refreshes the numbers in docs/ every week, so keep whichever copy is newer
const numbersFor = (t) => {
  const f = `${encodeURIComponent(t)}.json`;
  const raw = load(new URL(`../data/raw/${encodeURIComponent(t)}/financials.json`, import.meta.url));
  const here = load(new URL(`numbers/${f}`, OUT)) || load(new URL(`data/${f}`, OUT))?.numbers;
  if (!raw || !Object.keys(raw.tables).length) return here || null;
  return here && (here.fetched || "") > raw.fetched ? here : short(raw);
};
const numbers = new Map(json("tickers").map(([t]) => [t, numbersFor(t)]));
// a quarter that new-results.mjs put on a page on GitHub stays until the page here has it too
const order = (p) => +p.slice(4) * 4 + +p[1], auto = new Map();
for (const f of existsSync(new URL("view/", OUT)) ? readdirSync(new URL("view/", OUT)) : []) { const q = load(new URL(`view/${encodeURIComponent(f.slice(0, -5))}.json`, OUT))?.quarters?.filter((x) => x.auto); if (q?.length) auto.set(decodeURIComponent(f.slice(0, -5)), q); }
const INDUSTRY = load(new URL("data/industry.json", OUT)); // totals for a whole industry, kept fresh in docs/ by pipeline/company/industry.py
rmSync(OUT, { recursive: true, force: true });
mkdirSync(new URL("data/", OUT), { recursive: true }); mkdirSync(new URL("view/", OUT));
for (const f of ["app.js", "explore.js", "excel.js", "card.js", "styles.css"]) copyFileSync(new URL(f, WEB), new URL(f, OUT));
writeFileSync(new URL(".nojekyll", OUT), "");

const put = (f, d) => writeFileSync(new URL(`data/${f}.json`, OUT), JSON.stringify(d));
const VIEW = new URL("../data/next/view/", import.meta.url); // the overview of a company (pipeline/company/build.mjs)
const PEOPLE = (t) => new URL(`../data/next/people/${encodeURIComponent(t)}/public.json`, import.meta.url); // people.mjs, once checked
const FILED = load(new URL("../data/next/filed.json", import.meta.url)) || {}; // the day the newest quarter reached the exchange
const MONTHLY = (t) => new URL(`../data/next/monthly/${encodeURIComponent(t)}/public.json`, import.meta.url); // monthly.mjs, once checked
const PASSED = new URL("../data/next/plan/approved.txt", import.meta.url), STORIES = existsSync(PASSED) && new Set(readFileSync(PASSED, "utf8").split("\n")), approved = (t) => !STORIES || STORIES.has(t); // a timeline goes out only once it has been read and approved
const STORY = (t) => new URL(`../data/next/timeline/${encodeURIComponent(t)}/public.json`, import.meta.url); // timeline.mjs, once checked
const NOTES = JSON.parse(readFileSync(new URL("./company/notes.json", import.meta.url), "utf8")); // a few words under a sales or division chart that changes basis part way
const viewOf = (t) => { const v = JSON.parse(readFileSync(new URL(`${encodeURIComponent(t)}.json`, VIEW), "utf8")); for (const [name, note] of Object.entries(NOTES[t] || {})) { if (name === "sales") v.salesNote = note; for (const d of v.divisions || []) if (d.name === name) d.note = note; } for (const m of [...v.measures, ...v.mix]) if (m.note) m.note = m.note[0].toUpperCase() + m.note.slice(1); if (existsSync(PEOPLE(t))) v.people = JSON.parse(readFileSync(PEOPLE(t), "utf8")); for (const q of auto.get(t) || []) if (order(q.period) === order(v.quarters.at(-1).period) + 1) v.quarters.push(q); if (FILED[t]) v.filed = FILED[t]; const au = v.quarters.at(-1); if (au?.auto) v.filed = [au.period, au.filed]; if (existsSync(MONTHLY(t))) v.monthly = JSON.parse(readFileSync(MONTHLY(t), "utf8")); if (approved(t) && existsSync(STORY(t))) v.story = JSON.parse(readFileSync(STORY(t), "utf8")); return v; };
const LIST = new URL("../data/next/ready.json", import.meta.url), READY = new Set(existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : []); // only companies whose every chart has been checked
const index = json("index").map((c) => ({ ...c, view: (READY.has(c.ticker) && existsSync(new URL(`${encodeURIComponent(c.ticker)}.json`, VIEW))) || undefined }));
// a company whose overview is ready before its calls have been read for promises
const done = new Set(index.map((c) => c.ticker)), only = new Set();
for (const [ticker, company] of json("tickers")) if (READY.has(ticker) && !done.has(ticker) && existsSync(new URL(`${encodeURIComponent(ticker)}.json`, VIEW))) { index.push({ ticker, company, view: true }); only.add(ticker); }
// biggest first: the home page opens on the first few, and search settles ties by this order
const size = (t) => { try { return +viewOf(t).ratios.find((r) => r.name === "Market value").value.replace(/[^0-9.]/g, "") || 0; } catch { return 0; } };
{ const by = new Map(index.map((c) => [c.ticker, c.view ? size(c.ticker) : 0])); index.sort((a, b) => by.get(b.ticker) - by.get(a.ticker)); }
const company = (t) => (only.has(t) ? { ticker: t, company: index.find((c) => c.ticker === t).company } : json(t));
// a new version of the script or styles gets a new address, so nobody sees a stale mix
const stamp = (f) => `${f}?v=${createHash("sha1").update(readFileSync(new URL(f, WEB))).digest("hex").slice(0, 8)}`;
if (INDUSTRY) put("industry", INDUSTRY);
const hash = createHash("sha1"); hash.update(JSON.stringify(INDUSTRY || 0)); hash.update(JSON.stringify([index, json("tickers"), [...numbers]]));
for (const { ticker, view } of index) { hash.update(JSON.stringify(company(ticker))); if (view) hash.update(JSON.stringify(viewOf(ticker))); }
const V = hash.digest("hex").slice(0, 8);
const shell = readFileSync(new URL("index.html", WEB), "utf8").replace("<html ", `<html data-x="${stamp("explore.js").split("=")[1]}${stamp("excel.js").split("=")[1]}" `).replace('"app.js"', `"${stamp("app.js")}"`).replace('"styles.css"', `"${stamp("styles.css")}"`).replace("<html ", `<html data-public data-live="${LIVE}" data-v="${V}" `);
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
let figures = 0;
for (const { ticker, view } of index) {
  const d = company(ticker);
  d.numbers = numbers.get(ticker) || undefined;
  put(ticker, d);
  const enc = encodeURIComponent(ticker);
  if (view) writeFileSync(new URL(`view/${enc}.json`, OUT), JSON.stringify(viewOf(ticker)));
  // ask for the company's data with the page itself, not after the script has run
  const early = [`data/${enc}.json`, ...(view ? [`view/${enc}.json`] : []), "data/tickers.json", "data/index.json"].map((f) => `<link rel="preload" as="fetch" crossorigin href="${f}?v=${V}">`).join("\n");
  // GitHub answers /vaada/INFY with INFY.html, so a shared link is a real page with its own title
  const title = esc(!d.counts ? d.company : d.due ? `${d.company}: ${d.counts.kept} of ${d.due} kept` : `${d.company}: ${d.counts.pending} pending`);
  writeFileSync(new URL(`${encodeURIComponent(ticker)}.html`, OUT), shell.replace("<title>Vaada</title>", `<title>${title}</title>\n<meta property="og:title" content="${title}">\n<meta property="og:site_name" content="Vaada">\n${early}`));
}
put("index", index);
put("tickers", json("tickers"));
writeAll(OUT);
for (const [f, title] of [["latest", "Latest results"], ["sectors", "Sectors"], ["find", "Find companies"], ["compare", "Compare companies"]]) writeFileSync(new URL(`${f}.html`, OUT), shell.replace("<title>Vaada</title>", `<title>${title}: Vaada</title>\n<meta property="og:title" content="${title}">\n<meta property="og:site_name" content="Vaada">`));
for (const f of ["index.html", "404.html"]) writeFileSync(new URL(f, OUT), shell); // 404.html answers for every company without a page of its own
mkdirSync(new URL("numbers/", OUT));
const read = new Set(index.map((c) => c.ticker));
for (const [t, n] of numbers) {
  if (read.has(t) || !n) continue;
  writeFileSync(new URL(`numbers/${encodeURIComponent(t)}.json`, OUT), JSON.stringify(n));
  figures++;
}
console.log(`${index.length} companies with a page, ${only.size} of them without promises yet, ${figures} more with numbers`);
