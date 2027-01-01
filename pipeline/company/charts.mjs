// Reads bar and line charts by position, with no model: a row of quarters along the bottom, and above each quarter the number printed on its bar.
import { readFileSync, existsSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(p, new URL("../../data/next/", import.meta.url)));
const PER = /^(?:Q([1-4])\s?[-']?\s?F(?:Y|V)?\s?[-']?\s?(?:20)?(\d\d)|([1-4])Q\s?(?:FY)?\s?'?(?:20)?(\d\d)|FY\s?[-']?\s?(?:20)?(\d\d))[*#^]?$/i;
const per = (s) => { const m = PER.exec(s.trim().replace(/^[0O](?=[1-4]\s?FY)/, "Q")); return m ? (m[1] ? `Q${m[1]}FY${m[2]}` : m[3] ? `Q${m[3]}FY${m[4]}` : `FY${m[5]}`) : null; };
const MO = { mar: 4, jun: 1, sep: 2, dec: 3 };
export const perAny = (s) => { const p = per(s); if (p) return p; const m = /^(mar|jun|sep|sept|dec)[a-z]*\.?\s?[-'’ ]{0,2}(?:20)?(\d\d)[*#^]?$/i.exec(s.trim()); if (!m) return null; const q = MO[m[1].slice(0, 3).toLowerCase()]; return `Q${q}FY${q === 4 ? m[2] : String(+m[2] + 1).padStart(2, "0")}`; };
const idx = (p) => (p.length === 6 ? +p.slice(4) * 4 + +p[1] : +p.slice(2) * 4 + 100000);
const NUM = /^[(\-−–]?\s?(?:₹|\$|Rs\.?)?\s?(?:\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(?:\.\d+)?\s?%?\)?x?$/, val = (s) => (/^[(\-−–]/.test(s) ? -1 : 1) * parseFloat(s.replace(/[^\d.]/g, ""));
const now = new Date(), FY = (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) % 100;
export function typed(pdf) { // every word with its place, page by page
  const x = execFileSync("pdftotext", ["-bbox", pdf, "-"], { maxBuffer: 3e8 }).toString(), un = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
  return x.split("<page ").slice(1).map((p) => { const [, W, H] = p.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number), ws = [...p.matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([^<]*)</g)].map((m) => [m[1] / W, m[2] / H, m[3] / W, m[4] / H, un(m[5])]);
    const out = []; for (const w of ws) { const l = out.at(-1); if (l && Math.abs(l[1] - w[1]) < 0.004 && w[0] - l[2] < (w[3] - w[1]) * 0.22 * (H / W) + 0.001 && w[0] >= l[2] - 0.002 && !(NUM.test(l[4]) && NUM.test(w[4]))) { l[2] = w[2]; l[3] = Math.max(l[3], w[3]); l[4] += ` ${w[4]}`; } else out.push([...w]); } return out; });
}
export function charts(t, docs) {
  const drawn = existsSync(at(`../raw/${t}/boxes.json`)) ? JSON.parse(readFileSync(at(`../raw/${t}/boxes.json`), "utf8")) : {}, out = [];
  for (const d of docs) {
    let text = []; try { text = readFileSync(at(`../raw/${t}/${d.id}.txt`), "utf8").split("\f"); } catch {}
    const headOf = (i) => (text[i] || "").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => /[a-z]{4}/i.test(l)).slice(0, 2).join(" / ").slice(0, 110);
    let pages; try { pages = typed(at(`../raw/${t}/${d.id}.pdf`)); } catch { continue; }
    pages.forEach((words, pi) => { for (const ws of [words, drawn[d.id]?.[pi + 1]].filter(Boolean)) out.push(...onPage(ws).map((c) => ({ doc: d.id, page: pi + 1, head: headOf(pi), ...c }))); });
  }
  return out;
}
function onPage(ws) {
  const box = ws.filter((w) => w.length > 4 && w[4]).map(([x0, y0, x1, y1, s]) => ({ x0, y0, x1, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, s })), marks = box.map((b) => ({ ...b, p: perAny(b.s) })).filter((b) => b.p).sort((a, b) => a.y - b.y), rows = [];
  for (const m of marks) { const r = rows.find((r) => Math.abs(r[0].y - m.y) < 0.012); r ? r.push(m) : rows.push([m]); }
  const axes = [];
  for (const r of rows) { r.sort((a, b) => a.x - b.x); let run = []; const end = () => { if (run.length >= 3) axes.push(run); run = []; };
    for (const m of r) { const l = run.at(-1); if (l && (idx(m.p) <= idx(l.p) || m.p.length !== l.p.length || (run.length > 1 && m.x - l.x > 1.7 * (l.x - run.at(-2).x)))) end(); run.push(m); } end(); }
  return axes.flatMap((ax) => {
    if (ax.some((m) => m.p.length === 4 && +m.p.slice(2) > FY)) return []; // part of a year
    if (ax[0].p.length === 6 && new Set(ax.map((m) => m.p.slice(0, 2))).size === 1) return []; // one point a year: may be a whole year, not a quarter
    const step = (ax.at(-1).x - ax[0].x) / (ax.length - 1), L = ax[0].x - step * 0.6, R = ax.at(-1).x + step * 0.6, bottom = Math.min(...ax.map((m) => m.y0));
    const top = Math.max(0, ...axes.filter((o) => o !== ax && o[0].y < bottom - 0.03 && o.at(-1).x > L && o[0].x < R).map((o) => o[0].y1)), inside = box.filter((b) => b.y < bottom && b.y > top && b.x > L && b.x < R && !perAny(b.s));
    const ns = inside.filter((b) => NUM.test(b.s)), hits = ax.map((m) => ns.filter((n) => Math.abs(n.x - m.x) < step * 0.3));
    if (hits.some((h) => h.length !== 1)) return []; // every quarter has one number above it and only one, or the chart is left alone
    const vs = hits.map((h) => h[0]), pct = vs.filter((v) => /%/.test(v.s)).length; if (pct && pct < vs.length) return [];
    const high = Math.min(...vs.map((v) => v.y0)), words = box.filter((b) => /[a-z]{3}/i.test(b.s) && !perAny(b.s) && b.y1 <= high + 0.012 && b.y > top && b.x1 > L && b.x0 < R).sort((a, b) => b.y - a.y), line = words.filter((w) => Math.abs(w.y - words[0].y) < 0.014).sort((a, b) => a.x - b.x);
    return [{ label: line.map((w) => w.s).join(" ").replace(/^[•■·\s]+/, ""), points: ax.map((m, i) => ({ period: m.p, value: val(vs[i].s), raw: vs[i].s })), chart: true }];
  });
}
// Is this set of numbers printed above (or under) exactly these quarters on this page? Used to prove what a reader saw in a picture.
const WORDS = new Map();
const wordsOf = (t, doc, page) => { const k = `${t}|${doc}`; if (!WORDS.has(k)) { const f = at(`../raw/${t}/boxes.json`); WORDS.set(k, { pages: typed(at(`../raw/${t}/${doc}.pdf`)), drawn: (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {})[doc] || {} }); } const w = WORDS.get(k); return [w.pages[page - 1], w.drawn[page]].filter(Boolean); };
export function stands(t, doc, page, points) {
  const want = Object.entries(points); let why = `quarters not found in one row on ${doc} page ${page}`;
  for (const ws of wordsOf(t, doc, page)) {
    const box = ws.filter((w) => w.length > 4 && w[4]).map(([x0, y0, x1, y1, s]) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: s.trim(), p: perAny(s) }));
    for (const first of box.filter((b) => b.p === want[0][0])) {
      const row = want.map(([p]) => box.filter((b) => b.p === p && Math.abs(b.y - first.y) < 0.014).sort((a, b) => Math.abs(a.x - first.x) - Math.abs(b.x - first.x))[0]); if (row.some((r) => !r)) continue;
      const mates = box.filter((b) => b.p && Math.abs(b.y - first.y) < 0.014).sort((a, b) => a.x - b.x), step = Math.min(...mates.slice(1).map((m, i) => m.x - mates[i].x).filter((d) => d > 0.01)); if (!Number.isFinite(step)) continue;
      const off = want.map(([p, v], i) => box.some((b) => NUM.test(b.s) && Math.abs(Math.abs(val(b.s)) - Math.abs(v)) < 1e-9 && Math.abs(b.x - row[i].x) < step * 0.5) ? null : `${p}=${v}`).filter(Boolean);
      if (!off.length) return null; why = `not printed above its quarter on ${doc} page ${page}: ${off.join(" ")}`;
    }
  }
  return why;
}
if (process.argv[1]?.endsWith("charts.mjs")) { const t = process.argv[2], docs = JSON.parse(readFileSync(at(`../raw/${t}/docs.json`), "utf8")).filter((d) => d.kind === "Presentation" && d.pages <= 130), all = charts(t, docs); console.log(t, all.length, "charts"); for (const r of all.slice(0, +process.argv[3] || 400)) console.log(` ${r.doc} p${r.page} ${r.label.slice(0, 70)} | ${r.points.map((p) => `${p.period}=${p.raw}`).join(" ")}`); }
