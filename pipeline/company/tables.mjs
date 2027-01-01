// Finds tables whose columns are quarters or years and lifts every row, with no model: [{ doc, page, head, label, points: [{period, value, raw}], quote }]
import { readFileSync } from "node:fs";
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const P = /\b(?:Q([1-4])\s?[-']?\s?(?:FY)?\s?[-']?\s?(?:20)?(\d\d)|([1-4])Q\s?(?:FY)?\s?'?(?:20)?(\d\d)|FY\s?[-']?\s?(?:20)?(\d\d)|(Mar|Jun|Sep|Dec)[a-z]*[ '’-]{1,2}(?:3[01],? )?(?:20)?(\d\d))\b(?![\d,.])/gi;
const period = (m) => { if (m[1]) return `Q${m[1]}FY${m[2]}`; if (m[3]) return `Q${m[3]}FY${m[4]}`; if (m[5]) return `FY${m[5]}`; const n = MON[m[6].toLowerCase()], y = +m[7]; return { 3: `Q4FY${y}`, 6: `Q1FY${y + 1}`, 9: `Q2FY${y + 1}`, 12: `Q3FY${y + 1}` }[n]; };
const V = /(?<![\w.])\(?[-−–]?\s?(?:₹|\$|Rs\.?)?\s?\d[\d,]*(?:\.\d+)?\s?%?\)?x?(?![\w])|(?<=\s{2})[-–](?=\s|$)/g;
const now = new Date(), FY = (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) % 100; // the last full year to March
export function tables(text, doc) {
  const out = [];
  text.split("\f").forEach((page, pi) => {
    let block = "", head = null, where = [], placed = true, title = "", since = 0, extra = 0, section = "";
    const lines = page.split("\n");
    for (const line of lines) {
      const hm = [...line.matchAll(P)], hs = hm.map(period), rest = line.replace(P, "").replace(/[^a-z]/gi, "");
      if (hs.some((h) => h.length === 4 && +h.slice(2) > FY)) { head = null; continue; }
      if (hs.length >= 3 && new Set(hs).size === hs.length && rest.length < 60) { extra = /reported|growth|yoy|qoq|change|y-o-y/i.test(rest) ? 3 : 0; head = hs; where = hm.map((x) => x.index + x[0].length / 2); placed = !hm.slice(1).every((x, i) => x.index - hm[i].index - hm[i][0].length === 3); since = 0; title = line.replace(P, "").trim(); continue; }
      if (/six months|half.?year|nine months|year ended|\bH[12]\b|\b9M\b|cumulative/i.test(line) || (hs.length && rest.length < 60)) { head = null; continue; } // not quarters, or a header that no longer fits
      if (/^\s*\S/.test(line) && !/\d/.test(line) && line.trim().length < 50 && !/^\s*\(?in |unless/i.test(line)) { section = line.trim(); if (!/metrics$/i.test(section)) block = section; }
      if (!head) continue;
      if (++since > 45) { head = null; continue; }
      const m = line.match(/^\s*((?:\S+ )*?\S*[a-z]\S*(?: \S+)*?)\s{2,}(.+)$/i); if (!m) continue;
      const from = line.length - m[2].length - 2, hits = [...("  " + m[2]).matchAll(V)].map((x) => ({ s: x[0].trim(), c: from + x.index + x[0].length - x[0].trim().length / 2 }));
      let vs = hits.map((x) => x.s), loose = false; // loose: right number of columns, but not under their headings; used only where a person has checked the table
      if (vs.length < head.length || vs.length > head.length + extra || m[2].replace(V, "").replace(/[\s|]/g, "").length > 3) continue; // every column filled, nothing else on the line
      // each number goes to the heading it stands under, or the line is left alone. Text read from a picture keeps order but not position, so there the count alone must match
      if (vs.length > head.length || placed) {
        const gaps = where.slice(1).map((w, i) => w - where[i]), step = Math.min(...gaps);
        if (vs.length > head.length) { const got = where.map((w) => hits.reduce((x, y) => (Math.abs(y.c - w) < Math.abs(x.c - w) ? y : x))); if (new Set(got).size < head.length || got.some((g, i) => Math.abs(g.c - where[i]) > step * 0.5)) continue; vs = got.map((g) => g.s); }
        else if (hits.some((h, i) => Math.abs(h.c - where[i]) > 0.8 * Math.min(gaps[i - 1] ?? Infinity, gaps[i] ?? Infinity))) loose = true; // same count: a little drift is fine, a whole column is not
      }
      const pcts = vs.filter((v) => /%/.test(v)).length, real = vs.filter((v) => !/^[-–]$/.test(v)).length; if (pcts && pcts < real) continue; // amounts and percentages on one line: the columns do not match
      const num = (s) => (/^[-–]$/.test(s) ? null : (/^\(|^[-−–]/.test(s) ? -1 : 1) * parseFloat(s.replace(/[^\d.]/g, "")));
      out.push({ ...(loose ? { loose } : {}), doc, page: pi + 1, section, block, label: m[1].trim(), points: head.map((p, i) => ({ period: p, value: num(vs[i]), raw: vs[i] })).filter((p) => p.value !== null && !Number.isNaN(p.value) && (!/,/.test(p.raw) || /^\D*\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?\D*$/.test(p.raw))), quote: line.trim().replace(/\s+/g, " ") });
    }
  });
  return out;
}
// "This quarter, same quarter last year, growth": a line is taken only when its own arithmetic holds, so the printed growth proves both amounts and both columns.
const COL = new RegExp(`(?<cum>\\b(?:H[12]|9M|6M|12M|1H|2H)\\s?[-']?\\s?(?:FY)?\\s?[-']?\\s?(?:20)?\\d\\d\\b)|(?<grow>(?:%\\s?)?\\b(?:Y-?o-?Y|Q-?o-?Q|growth|change|chg|var(?:iance)?)\\b\\.?(?:\\s?\\(?(?:growth|change|chg|%|bps)\\)?\\.?)*)|(?<per>${P.source})`, "gi");
const ord = (p) => (p.length === 4 ? +p.slice(2) * 4 : +p.slice(4) * 4 + +p[1]);
const grown = (x, y, g, bps, pctRow, dec) => {
  if (bps) return Math.abs((x - y) * 100 - g) <= 10 ** (2 - dec) * 1.01;
  if (pctRow) return Math.abs(x - y - g) <= 10 ** -dec * 1.01 + 0.01;
  if (!(y > 0)) return false; const slack = (0.5 * 10 ** -dec * 100 * (1 + Math.abs(x / y))) / y; return slack < 4 && Math.abs((x / y - 1) * 100 - g) <= 0.56 + slack;
};
export function pairs(text, doc) {
  const out = [];
  text.split("\f").forEach((page, pi) => {
    let cols = null, since = 0, basis = "", section = "", unit = "";
    for (const line of page.split("\n")) {
      const b = line.match(/standalone|consolidated/i); if (b) basis = b[0].toLowerCase();
      const cs = [...line.matchAll(COL)].map((m) => ({ kind: m.groups.cum ? "cum" : m.groups.grow ? "grow" : "per", name: m[0], c: m.index + m[0].length / 2, period: m.groups.per ? period([...m[0].matchAll(P)][0]) : null }));
      if (cs.filter((c) => c.kind === "per").length >= 2 && cs.some((c) => c.kind === "grow") && line.replace(COL, "").replace(/[^a-z]/gi, "").length < 60) { cols = cs; since = 0; unit = (line.match(/(?:₹|Rs\.?|INR)[^)]{0,20}(?:cr|mn|million|bn|billion|lakh)[a-z]*/i) || [""])[0]; continue; }
      if (cs.filter((c) => c.kind !== "grow").length >= 2) { cols = null; continue; }
      if (/^\s*\S/.test(line) && !/\d/.test(line) && line.trim().length < 50 && !/^\s*\(?in |unless|standalone|consolidated/i.test(line)) section = line.trim();
      if (!cols) continue; if (++since > 45) { cols = null; continue; }
      const m = line.match(/^\s*((?:\S+ )*?\S*[a-z]\S*(?: \S+)*?)\s{2,}(.+)$/i); if (!m) continue;
      const from = line.length - m[2].length - 2, rest = "  " + m[2];
      const hits = [...rest.matchAll(V)].map((x) => ({ s: x[0].trim(), c: from + x.index + x[0].length - x[0].trim().length / 2, bps: /^\s?(?:bps|bp\b|basis)/i.test(rest.slice(x.index + x[0].length)) })); if (hits.length < 3) continue;
      const step = Math.min(...cols.slice(1).map((c, i) => c.c - cols[i].c)); let got = hits.length === cols.length ? hits : cols.map((c) => { const h = hits.reduce((x, y) => (Math.abs(y.c - c.c) < Math.abs(x.c - c.c) ? y : x)); return Math.abs(h.c - c.c) <= step * 0.6 ? h : null; });
      if (new Set(got.filter(Boolean)).size < got.filter(Boolean).length) continue;
      const num = (h) => (!h || /^[-–]$/.test(h.s) ? null : (/^\(|^[-−–]/.test(h.s) ? -1 : 1) * parseFloat(h.s.replace(/[^\d.]/g, "")));
      const good = (h) => h && (!/,/.test(h.s) || /^\D*\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?\D*$/.test(h.s)), at = cols.map((c, i) => ({ ...c, h: got[i], v: num(got[i]) })), sure = new Set();
      for (const g of at) { if (g.kind !== "grow" || g.v === null) continue;
        for (const x of at) for (const y of at) { if (x.kind !== "per" || y.kind !== "per" || x.period.length !== y.period.length || x.v === null || y.v === null || !good(x.h) || !good(y.h)) continue;
          const gap = ord(x.period) - ord(y.period); if (/q-?o-?q/i.test(g.name) ? gap !== 1 : /y-?o-?y/i.test(g.name) ? gap !== 4 : gap !== 4 && gap !== 1) continue; if (x.c > g.c || (gap === 4 && y.c > g.c && at.some((z) => z.kind === "grow" && z.c > y.c))) continue;
          const pctRow = /%/.test(x.h.s) && /%/.test(y.h.s), dec = Math.min(...[x, y].map((z) => (z.h.s.split(".")[1] || "").replace(/\D/g, "").length)); if (/%/.test(x.h.s) !== /%/.test(y.h.s)) continue;
          if (Math.abs(g.v) < 0.05 && x.v !== y.v && !g.h.bps) continue;
          if (grown(x.v, y.v, g.v, g.h.bps, pctRow && !g.h.bps, dec)) { sure.add(x); sure.add(y); } } }
      if (sure.size < 2) continue;
      out.push({ proven: true, doc, page: pi + 1, section, block: basis, unit, label: m[1].trim(), points: [...sure].map((x) => ({ period: x.period, value: x.v, raw: x.h.s })), quote: line.trim().replace(/\s+/g, " ") });
    }
  });
  return out;
}
if (process.argv[1]?.endsWith("tables.mjs")) {
  const t = process.argv[2], docs = JSON.parse(readFileSync(new URL(`../raw/${t}/docs.json`, new URL("../../data/next/", import.meta.url)), "utf8"));
  const all = docs.filter((d) => d.kind !== "Annual report").flatMap((d) => tables(readFileSync(new URL(`../raw/${t}/${d.id}.txt`, new URL("../../data/next/", import.meta.url)), "utf8"), d.id));
  console.log(t, all.length, "rows"); const seen = new Set();
  for (const r of all) { const k = (r.section + r.label).toLowerCase(); if (seen.has(k)) continue; seen.add(k); console.log(` ${r.doc} p${r.page} [${r.section.slice(0, 30)}] ${r.label.slice(0, 60)} | ${r.points.map((p) => p.period + "=" + p.raw).join(" ")}`); }
}
