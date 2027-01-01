// node pipeline/company/fetch.mjs TICKER
// From the company's Screener page: the price line, peers' industry, and links. From BSE: newest annual report and the last 6 quarterly presentations.
import { writeFileSync, existsSync, mkdirSync, statSync, readFileSync, rmSync, renameSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { UA, screenerPage } from "../screener.mjs";
import { pageId } from "../financials.mjs";

const t = process.argv[2], dir = new URL(`../raw/${t}/`, new URL("../../data/next/", import.meta.url)), snap = new URL("snap/", new URL("../../data/next/", import.meta.url));
mkdirSync(snap, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
let page; for (let k = 0; !page; k++) { try { page = await screenerPage(pageId(t)); } catch (e) { if (k > 4 || e.status === 403) throw e; await sleep(60000); } }
const { html } = page;

const snapOf = (html) => {
  const i = html.indexOf('id="top-ratios"'), of = {};
  for (const li of html.slice(i, html.indexOf("</ul>", i)).split("<li").slice(1)) {
    const name = clean(li.match(/class="name"[^>]*>([\s\S]*?)<\/span>/)?.[1] || "");
    of[name] = [...li.matchAll(/class="number"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => clean(m[1]));
  }
  const at = (k, n = 0) => of[k]?.[n] || "";
  const links = (title) => clean(html.match(new RegExp(`<a href="/market/[^>]*title="${title}"[^>]*>([\\s\\S]*?)</a>`))?.[1] || "");
  return { price: at("Current Price"), cap: at("Market Cap"), high: at("High / Low"), low: at("High / Low", 1), pe: at("Stock P/E"), book: at("Book Value"), yield: at("Dividend Yield"), roce: at("ROCE"), roe: at("ROE"), sector: links("Broad Industry"), industry: links("Industry"), at: new Date().toISOString().slice(0, 10) };
};
let line = snapOf(html);
// some companies with no subsidiaries have a consolidated page with an empty top
if (!line.price || !line.industry) { await sleep(1500); const r = await fetch(`https://www.screener.in/company/${pageId(t)}/`, { headers: UA }); if (r.ok) { const own = snapOf(await r.text()); if (own.price) line = own; } }
if (!line.price) throw new Error("no price line on the page");
writeFileSync(new URL(`${t}.json`, snap), JSON.stringify(line));

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const quarter = (m, y) => { const q = [3, 3, 3, 4, 4, 4, 1, 1, 1, 2, 2, 2][m], fy = (m >= 6 ? y + 1 : y) % 100; return `Q${q}FY${String(fy).padStart(2, "0")}`; };
const docs = [];
const ar = html.match(/<a href="([^"]+)"[^>]*>\s*(?:Annual Report|Financial Year) 20(\d\d)/);
if (ar) docs.push({ id: `AR${ar[2]}`, kind: "Annual report", label: `Annual report FY${ar[2]}`, url: ar[1].replace(/&amp;/g, "&") });
const block = html.slice(html.indexOf("Concalls", html.indexOf('id="documents"')));
const taken = new Set();
for (const li of block.split("<li").slice(1)) {
  const when = li.match(/>\s*([A-Z][a-z]{2}) (\d{4})\s*</); if (!when) break;
  const ppt = li.match(/href="([^"]+)"[^>]*>\s*PPT\s*</), m = MON.indexOf(when[1]), q = quarter(m, +when[2]);
  if (ppt) docs.push({ id: `P${q}`, kind: "Presentation", label: `${q.slice(0, 2)} ${q.slice(2)} presentation`, month: `${when[1]} ${when[2]}`, url: ppt[1].replace(/&amp;/g, "&") });
}
const out = [];
for (const d of docs) {
  if (out.length >= 9) break;
  const age = (x) => { const m = /Q(\d)FY(\d\d)/.exec(x.id); return m ? +m[2] * 4 + +m[1] : Infinity; }; if (Math.max(...docs.map(age).filter(Number.isFinite)) - age(d) > 10) continue; // too old ever to be shown
  let id = d.id; for (let k = 2; taken.has(id); k++) id = `${d.id}b${k}`; taken.add(id);
  const pdf = new URL(`${id}.pdf`, dir), txt = new URL(`${id}.txt`, dir);
  if (!existsSync(pdf)) {
    try { execFileSync("curl", ["-sfL", "--connect-timeout", "20", "-m", "90", "-A", UA["user-agent"], "-o", `${pdf.pathname.replace(/%20/g, " ")}.part`, d.url]); renameSync(`${pdf.pathname.replace(/%20/g, " ")}.part`, pdf); } catch { console.log(`${t} ${id}: download failed`); continue; }
    await sleep(1200);
  }
  if (readFileSync(pdf).subarray(0, 4).toString() !== "%PDF") { rmSync(pdf); console.log(`${t} ${id}: not a PDF`); continue; }
  execFileSync("pdftotext", ["-layout", pdf.pathname.replace(/%20/g, " "), txt.pathname.replace(/%20/g, " ")], { stdio: "ignore" });
  const body = readFileSync(txt, "utf8");
  out.push({ ...d, id, pages: body.split("\f").length - 1, chars: body.replace(/\s+/g, " ").length, mb: +(statSync(pdf).size / 1e6).toFixed(1) });
}
writeFileSync(new URL("docs.json", dir), JSON.stringify(out, null, 1));
console.log(t, out.map((d) => `${d.id}:${d.pages}p/${Math.round(d.chars / 1000)}k`).join("  "));
