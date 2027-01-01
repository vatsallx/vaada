// node pipeline/company/sales.mjs TICKER : quarterly vehicle sales from the monthly releases (kind "Sales", see more.mjs). No model.
// Each quarter-end release prints the year so far, for this year and last. A quarter is that total less the total a quarter earlier,
// and is kept only if the release a year later gives the same quarter, or, for the newest four, if all the printed sums add up.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"; import { createHash } from "node:crypto";
const t = process.argv[2], raw = new URL(`../../data/raw/${t}/`, import.meta.url), docs = JSON.parse(readFileSync(new URL("docs.json", raw), "utf8")).filter((d) => d.kind === "Sales");
const int = (s) => +s.replace(/,/g, ""), N = "(\\d[\\d,]*)";
// row reader per company: text of one release -> { name: [this year so far, last year so far] }
const READ = {
  "BAJAJ-AUTO": (x) => { const y = x.slice(x.search(/\n\s*(YTD|Year to Date)/i)), out = {}; let sec = ""; if (y.length < 200) return out;
    for (const l of y.split("\n")) { if (/^\s*2-?\s?WHEELERS/i.test(l)) sec = "Two-wheelers"; else if (/^\s*COMMERCIAL/i.test(l)) sec = "Commercial vehicles"; else if (/^\s*TOTAL \(/i.test(l)) sec = "All vehicles"; const m = new RegExp(`^\\s*(DOMESTIC|EXPORTS?|SUB-?\\s?TOTAL|TOTAL)\\s+${N}\\s+${N}`, "i").exec(l); if (m && sec) out[`${sec} ${/dom/i.test(m[1]) ? "in India" : /exp/i.test(m[1]) ? "exported" : "sold"}`] ??= [int(m[2]), int(m[3])]; } return out; },
  ASHOKLEY: (x) => { const out = {}, i = x.search(/DOMESTIC\s*\+\s*EXPORTS?/i); if (i < 0) return out;
    const rows = (s) => Object.fromEntries(s.split("\n").map((l) => { const m = /^\s*(M&HCV Trucks?|M&HCV Bus(?:es)?|Total M&HCV|LCV|Total Vehicles)\b(.*)$/i.exec(l); if (!m) return null; const v = m[2].replace(/\(?-?\d+(?:\.\d+)?\s?%\)?/g, " ").match(/\d[\d,]*/g)?.map(int); return v?.length === 4 ? [m[1].toLowerCase().replace(/trucks?/, "trucks").replace(/bus(es)?/, "buses"), v.slice(2)] : null; }).filter(Boolean));
    const d = rows(x.slice(0, i)), a = rows(x.slice(i)), put = (n, r) => { if (r) out[n] = r; };
    put("All vehicles sold", a["total vehicles"]); put("Medium and heavy trucks sold", a["m&hcv trucks"]); put("Medium and heavy buses sold", a["m&hcv buses"]); put("Light vehicles sold", a.lcv);
    if (a["total vehicles"] && d["total vehicles"]) put("All vehicles exported", a["total vehicles"].map((v, k) => v - d["total vehicles"][k])); return out; },
};
const SUMS = { "BAJAJ-AUTO": [["All vehicles sold", "All vehicles in India", "All vehicles exported"], ["All vehicles sold", "Two-wheelers sold", "Commercial vehicles sold"], ["Two-wheelers sold", "Two-wheelers in India", "Two-wheelers exported"], ["Commercial vehicles sold", "Commercial vehicles in India", "Commercial vehicles exported"]], ASHOKLEY: [["All vehicles sold", "Medium and heavy trucks sold", "Medium and heavy buses sold", "Light vehicles sold"]] };
if (!READ[t]) { console.log(`${t}: no reader for its sales table`); process.exit(0); }
const by = new Map(); let bad = 0;
for (const d of docs) { const pages = readFileSync(new URL(`${d.id}.txt`, raw), "utf8").split("\f"); let r = {}, page = 0; pages.forEach((p, i) => { const g = READ[t](p); if (Object.keys(g).length > Object.keys(r).length) { r = g; page = i + 1; } });
  const fits = Object.keys(r).length > 2 && SUMS[t].every(([w, ...ps]) => r[w] && ps.every((p) => r[p]) && [0, 1].every((k) => r[w][k] === ps.reduce((a, p) => a + r[p][k], 0)));
  if (!fits) { bad++; console.log(`${d.id}: ${Object.keys(r).length ? "sums do not add up" : "table not found"}, not used`, JSON.stringify(r).slice(0, 300)); continue; } by.set(d.id.slice(1), { r, page, doc: d.id }); }
const back = (p) => `${p.slice(0, 4)}${+p.slice(4) - 1}`, lines = new Map(), notes = [];
const so = (p, n) => { const a = by.get(p)?.r[n]?.[0], b = by.get(`${p.slice(0, 4)}${+p.slice(4) + 1}`)?.r[n]?.[1]; return { a, b }; };
const next = (p) => `${p.slice(0, 4)}${+p.slice(4) + 1}`, f = (x) => x.toLocaleString("en-IN"), names = new Set([...by.values()].flatMap((x) => Object.keys(x.r)));
for (const p of new Set([...by.keys(), ...[...by.keys()].map(back)])) for (const n of names) { const q = +p[1], prev = `Q${q - 1}${p.slice(2)}`, now = so(p, n), was = q === 1 ? { a: 0, b: 0 } : so(prev, n);
  const own = now.a !== undefined && was.a !== undefined, later = now.b !== undefined && was.b !== undefined; if (!own && !later) continue; // one basis for the whole sum: this year's releases, or next year's
  const [x, y] = own ? [now.a, was.a] : [now.b, was.b], v = x - y, from = by.get(own ? p : next(p)); if (own && later && Math.abs((now.b - was.b) / v - 1) > 0.005) { notes.push(`${n} ${p}: ${v}, a year later ${now.b - was.b}, not used`); continue; }
  (lines.get(n) || lines.set(n, []).get(n)).push({ period: p, value: v, doc: from.doc, page: from.page, quote: `${f(x)} less ${f(y)} is ${f(v)}` }); }
const order = (p) => +p.slice(4) * 4 + +p[1], out = [...lines].map(([label, points]) => ({ id: `S${createHash("sha1").update(`sales${label}`).digest("hex").slice(0, 4)}`, label, block: "monthly sales releases, quarters worked out from year-to-date totals", section: "", doc: points[0].doc, page: points[0].page, pct: false, yearly: false, points: points.sort((a, b) => order(a.period) - order(b.period)) }));
mkdirSync(new URL("../../data/next/sales/", import.meta.url), { recursive: true }); writeFileSync(new URL(`../../data/next/sales/${t}.json`, import.meta.url), JSON.stringify(out)); notes.forEach((n) => console.log(n));
for (const l of out) console.log(l.id, l.label, "|", l.points.map((p) => `${p.period}=${p.value}`).join(" "));
