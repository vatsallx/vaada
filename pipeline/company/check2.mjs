// node pipeline/company/check2.mjs TICKER : quotes are in the document, on the page cited, and hold the number
import { readFileSync } from "node:fs";
import { stands } from "./charts.mjs";
import { SECTORS, COMMON, MIX, sectorOf } from "./sectors.mjs";
const t = process.argv[2], load = (p) => JSON.parse(readFileSync(new URL(p, new URL("../../data/next/", import.meta.url)), "utf8"));
const b = load(`work/${t}.sheet.json`), sec = sectorOf(load(`snap/${t}.json`).industry);
const ids = new Set([...SECTORS[sec].measures, ...COMMON].map((m) => m.id)), bad = [];
const squash = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
const text = {}; const doc = (d) => (text[d] ??= (() => { try { return readFileSync(new URL(`../raw/${t}/${d}.txt`, new URL("../../data/next/", import.meta.url)), "utf8").split("\f").map(squash); } catch { return null; } })());
const nums = (q) => (String(q).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number);
let n = 0;
const test = (w, x, v) => {
  n++;
  const pages = doc(x.doc); if (!pages) return bad.push(`${w}: no document ${x.doc}`);
  const q = squash(x.quote); if (q.length < 12) return bad.push(`${w}: quote too short`);
  const where = x.page ? pages[x.page - 1] || "" : pages.join("");
  if (!where.includes(q)) return bad.push(`${w}: quote is not in ${x.doc}${x.page ? ` page ${x.page}` : ""}`);
  if (!nums(x.quote).includes(Math.abs(v))) bad.push(`${w}: ${v} is not in the quote`);
};
const all = new Map((() => { try { return load(`work/${t}.series.json`); } catch { return []; } })().map((s) => [s.id, s]));
const UNITS = new Set(["", "%", "₹", "₹ crore", "₹ million", "₹ billion", "₹ lakh", "₹ thousand", "₹ lakh crore", "₹ trillion", "US$", "US$ million", "US$ billion", "US$ bn", "US$ m", "million", "billion", "lakh", "crore", "thousand", "million tonnes", "thousand tonnes", "tonnes", "million sq ft", "GW", "MW", "days", "times", "billion units", "million units", "GB a month", "% of sales", "litres", "million litres", "km", "months", "years", "minutes", "hours", "acres"]);
const lines = (w, m) => { for (const id of m.series || []) { const s = all.get(id); if (!s) { bad.push(`${w}: no line ${id}`); continue; } n++; if (m.unit === undefined) bad.push(`${w}: unit missing`); else if (!UNITS.has(m.unit)) bad.push(`${w}: unit "${m.unit}" is not one of ${[...UNITS].join(", ")}`); if (s.pct && !/%/.test(m.unit)) bad.push(`${w}: ${id} is in %`); if (/%/.test(m.unit) && !s.pct && s.points.some((p) => Math.abs(p.value) > 400)) bad.push(`${w}: ${id} does not look like %`); } const y = new Set((m.series || []).map((id) => all.get(id)?.yearly)); if (y.size > 1) bad.push(`${w}: quarterly and yearly lines mixed`); };
const near = (a, b) => Math.abs(a - b) <= Math.max(Math.abs(a) * 0.03, 0.051);
const seenOk = (w, m) => { const got = new Map(); for (const s of m.seen || []) { if (m.unit === undefined || !UNITS.has(m.unit)) bad.push(`${w}: unit "${m.unit}" is not allowed`); const ps = Object.entries(s.points || {}); if (ps.length < 2) { bad.push(`${w}: seen needs 2 quarters or more`); continue; } if (new Set(ps.map(([p]) => p.length)).size > 1) bad.push(`${w}: quarters and years mixed`); n += ps.length; const no = stands(t, s.doc, s.page, s.points); if (no) bad.push(`${w}: ${no}`); for (const [p, v] of ps) { if (got.has(p) && !near(got.get(p), v)) bad.push(`${w}: ${p} is ${got.get(p)} on one page and ${v} on another`); got.set(p, got.get(p) ?? v); } } for (const id of m.series || []) for (const q of all.get(id)?.points || []) if (got.has(q.period) && !near(got.get(q.period), q.value)) bad.push(`${w}: ${q.period} is ${got.get(q.period)} in the picture and ${q.value} in line ${id}`); };
const order = (p) => { const m = /^(?:Q([1-4]))?FY(\d\d)$/.exec(p); return m ? +m[2] * 4 + (m[1] ? +m[1] - 4 : 0.5) : NaN; };
if (!b.about || b.about.split(/\s+/).length > 18) bad.push("about: missing or over 18 words");
for (const [id, m] of Object.entries(b.measures)) {
  if (!ids.has(id)) { bad.push(`${id}: not a listed measure`); continue; }
  const seen = new Set(); lines(id, m); seenOk(id, m);
  for (const p of m.points || []) { if (Number.isNaN(order(p.period))) bad.push(`${id} ${p.period}: bad period`); if (seen.has(p.period)) bad.push(`${id} ${p.period}: twice`); seen.add(p.period); test(`${id} ${p.period}`, p, p.value); }
}
if ((b.extra || []).length > 4) bad.push("extra: more than 4");
for (const x of b.extra || []) { if (!x.series?.length && !x.seen?.length && !(x.points?.length >= 4)) bad.push(`extra ${x.name}: needs a line, a picture, or 4 quoted quarters`); if (x.points && !UNITS.has(x.unit)) bad.push(`extra ${x.name}: unit "${x.unit}" is not allowed`);
  { const had = new Set(); for (const p of x.points || []) { if (Number.isNaN(order(p.period))) bad.push(`extra ${x.name} ${p.period}: bad period`); if (had.has(p.period)) bad.push(`extra ${x.name} ${p.period}: twice`); had.add(p.period); test(`extra ${x.name} ${p.period}`, p, p.value); } }
  seenOk(`extra ${x.name}`, x); if (x.name.split(" ").length > 5) bad.push(`extra ${x.name}: name too long`); lines(`extra ${x.name}`, x); }
for (const [id, m] of Object.entries(b.mix || {})) {
  if (!(id in MIX)) bad.push(`mix ${id}: not listed`);
  const s = m.parts.reduce((a, p) => a + p.value, 0); if (m.total) { test(`mix ${id} total`, { doc: m.doc, page: m.page, ...m.total }, m.total.value); if (Math.abs(s / m.total.value - 1) > 0.02) bad.push(`mix ${id}: parts add up to ${s}, the total is ${m.total.value}`); }
  else if (s < 97 || s > 103) bad.push(`mix ${id}: adds up to ${s}`);
  for (const p of m.parts) test(`mix ${id} ${p.name}`, { ...p, doc: p.doc || m.doc, page: p.page || m.page }, p.value);
}
// not errors: quarters worth a second look
const newest = Math.max(...load(`nse/${t}.json`).quarters.map((q) => order(q.period))), say = (o) => `Q${((o - 1) % 4) + 1}FY${Math.floor((o - 1) / 4) + 1 }`;
for (const [w, m] of [...Object.entries(b.measures), ...(b.extra || []).map((x) => [x.name, x])]) {
  const ps = new Set([...(m.series || []).flatMap((id) => all.get(id)?.points || []).map((p) => p.period), ...(m.seen || []).flatMap((s) => Object.keys(s.points)), ...(m.points || []).map((p) => p.period)].filter((p) => p[0] === "Q").map(order)); if (!ps.size) continue;
  const miss = []; for (let o = Math.max(Math.min(...ps), newest - 11); o <= newest; o++) if (!ps.has(o)) miss.push(say(o)); if (miss.length) console.log(`LOOK ${w}: nothing for ${miss.join(", ")}`);
}
console.log(bad.length ? bad.join("\n") : `${t}: ${n} numbers checked, all on the page cited`);
process.exit(bad.length ? 1 : 0);
