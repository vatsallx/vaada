// Every line of numbers by quarter or year in a company's presentations and results filings, from tables and drawn charts, joined across documents. No model.
// node pipeline/company/series.mjs TICKER lists them.
import { readFileSync, existsSync } from "node:fs"; import { createHash } from "node:crypto"; import { fileURLToPath } from "node:url"; import { tables, pairs } from "./tables.mjs"; import { charts } from "./charts.mjs";
const at = (p) => fileURLToPath(new URL(p, new URL("../../data/next/", import.meta.url))), age = (id) => { const m = /Q(\d)FY(\d\d)/.exec(id); return +m[2] * 4 + +m[1]; };
const key = (s) => s.toLowerCase().replace(/\(.*?\)|[\d,.%]+|[^a-z ]/g, " ").replace(/\s+/g, " ").trim(), near = (a, b) => Math.abs(a - b) <= Math.max(Math.abs(a) * 0.012, 0.051);
export const order = (p) => { const m = /^(?:Q([1-4]))?FY(\d\d)$/.exec(p); return m ? +m[2] * 4 + (m[1] ? +m[1] - 4 : 0.5) : NaN; };
export function series(t) {
  const docs = JSON.parse(readFileSync(at(`../raw/${t}/docs.json`), "utf8")).filter((d) => d.kind !== "Annual report" && !/b\d$/.test(d.id) || d.kind === "Presentation").sort((a, b) => age(b.id) - age(a.id) || (a.kind === "Filing") - (b.kind === "Filing"));
  const rows = docs.flatMap((d) => { try { const x = readFileSync(at(`../raw/${t}/${d.id}.txt`), "utf8"); return [...tables(x, d.id), ...pairs(x, d.id)]; } catch { return []; } });
  rows.push(...charts(t, docs.filter((d) => d.kind === "Presentation" && d.pages <= 130)).map((c) => ({ ...c, block: "", section: "chart", quote: "" })));
  rows.sort((a, b) => age(b.doc) - age(a.doc)); // the newest document is believed first
  const now = Math.max(...docs.map((d) => order(/Q\dFY\d\d/.exec(d.id)[0]))), out = [], by = new Map();
  for (const r of rows) if (!r.loose) for (const yearly of [false, true]) {
    const pts = r.points.filter((p) => (p.period.length === 4) === yearly && Number.isFinite(p.value)); if (pts.length < 2) continue;
    if (new Set(pts.map((p) => p.period)).size < pts.length) continue;
    const pct = pts.filter((p) => /%/.test(p.raw || "")).length * 2 > pts.length, k = `${r.proven ? "p" : ""}${yearly}|${pct}|${key(r.label)}|${key(r.block)}`; if (key(r.label).length < 2) continue;
    if (r.proven && now - order(pts[0].period) > 12) continue; const mine = by.get(k) || by.set(k, []).get(k);
    let home = null; for (const s of mine) { let ok = 0, no = 0; for (const p of pts) { const q = s.points.get(p.period); if (q) near(q.value, p.value) ? ok++ : no++; } if (ok && no <= (ok + no) * 0.25) { home = s; home.restated += no; break; } }
    if (!home) { home = { proven: Boolean(r.proven), unit: r.unit || "", label: r.label, block: r.block, section: r.section, yearly, pct, chart: Boolean(r.chart), doc: r.doc, page: r.page, head: r.head || "", points: new Map(), restated: 0, seen: 0 }; mine.push(home); out.push(home); }
    home.seen++; for (const p of pts) if (!home.points.has(p.period)) home.points.set(p.period, { period: p.period, value: p.value, raw: p.raw, doc: r.doc, page: r.page, quote: r.quote });
  }
  // pairs from different quarters' pages never overlap (Q1 with Q1, Q2 with Q2), so lines with the same name, basis and unit are joined, but only if nothing anywhere disagrees
  const fam = new Map(); for (const s of out) if (s.proven) { const k = `${s.yearly}|${s.pct}|${key(s.label)}`; (fam.get(k) || fam.set(k, []).get(k)).push(s); }
  const groups = []; for (const all of fam.values()) { const named = [...new Set(all.map((s) => s.block).filter(Boolean))]; if (named.length < 2) groups.push(all); else for (const b of ["", ...named]) groups.push(all.filter((s) => s.block === b)); }
  for (const mine of groups) { if (mine.length < 2) continue; mine.sort((a, b) => age(b.doc) - age(a.doc));
    const all = mine.flatMap((s) => [...s.points.values()]), v = all.map((p) => Math.abs(p.value)).filter(Boolean), clash = all.some((a) => all.some((b) => a.period === b.period && !near(a.value, b.value)));
    if (clash || new Set(mine.map((s) => s.unit.toLowerCase().replace(/[^a-z]/g, "")).filter(Boolean)).size > 1 || Math.max(...v) > Math.min(...v) * (mine[0].pct ? 2.5 : 4)) continue;
    const [home, ...rest] = mine; for (const s of rest) { for (const p of s.points.values()) if (!home.points.has(p.period)) home.points.set(p.period, p); home.seen += s.seen; s.points.clear(); } home.block ||= mine.find((s) => s.block)?.block || ""; }
  const done = out.filter((s) => s.points.size >= 3).map((s) => ({ ...s, points: [...s.points.values()].sort((a, b) => order(a.period) - order(b.period)) }));
  // a name made from what the line is, so a sheet written earlier can never point at a different line
  const used = new Set(); for (const s of done) { const h = createHash("sha1").update([s.yearly, s.pct, s.label, s.block, s.doc, s.page, s.points.map((p) => p.period + p.value)].join("|")).digest("hex"); let n = 4; while (used.has(`S${h.slice(0, n)}`)) n++; s.id = `S${h.slice(0, n)}`; used.add(s.id); }
  return [...(existsSync(at(`sales/${t}.json`)) ? JSON.parse(readFileSync(at(`sales/${t}.json`), "utf8")) : []), ...done]; // quarterly sales from monthly releases, see sales.mjs
}
export const say = (s) => `${s.id} [${s.doc} p${s.page}${s.chart ? " chart" : ""}] ${s.head ? `{${s.head}} ` : ""}${s.block && s.block !== s.label ? `${s.block.slice(0, 50)} > ` : ""}${s.label.slice(0, 90)} | ${s.points.slice(-12).map((p) => `${p.period}=${p.raw ?? p.value}`).join(" ")}`;
if (process.argv[1]?.endsWith("series.mjs")) { const s = series(process.argv[2]); console.log(process.argv[2], s.length); for (const x of s) console.log(say(x).slice(0, 260)); }
