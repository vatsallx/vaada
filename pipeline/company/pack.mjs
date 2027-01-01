// node pipeline/company/pack.mjs TICKER
// Picks the few pages a reader needs: for each measure of the company's sector, the pages in each document that name it next to numbers.
// Writes work/TICKER.pack.txt. No model involved.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
import { series, say } from "./series.mjs";
import { SECTORS, COMMON, MIX, sectorOf } from "./sectors.mjs";
const t = process.argv[2], raw = new URL(`../raw/${t}/`, new URL("../../data/next/", import.meta.url)), load = (u) => JSON.parse(readFileSync(u, "utf8"));
const snap = load(new URL(`snap/${t}.json`, new URL("../../data/next/", import.meta.url))), docs = load(new URL("docs.json", raw)), calls = load(new URL("manifest.json", raw)).calls;
const sec = sectorOf(snap.industry), S = SECTORS[sec];
const seen = new Set(), asks = [...S.measures, ...COMMON].filter((m) => !seen.has(m.id) && seen.add(m.id));
const no = (id) => { const m = /Q(\d)FY(\d\d)/.exec(id); return m ? +m[2] * 4 + +m[1] : 0; };
const tidy = (s) => s.replace(/[ \t]{3,}/g, "   ").replace(/\n{2,}/g, "\n").trim();
const digits = (s) => (s.match(/\d/g) || []).length;
const MIXRE = /(?:revenue|sales|turnover|business) (?:mix|break-?up|split|by|contribution)|product mix|geograph\w* (?:mix|break|revenue|wise)|segment|disaggregat\w+ (?:of )?revenue|channel mix/gi;
const out = [], used = {};
// 0. lines already lifted by code: the reader only points at them
const DULL = /\b(expens|tax|ebit|pat\b|pbt|profit|deprec|amorti|finance cost|total income|other income|eps|dividend|employee benefit|raw material|cost of|cash flow|cash generated|equity|liabilit|receivable|payable|inventor|reserves|goodwill|share capital|exceptional|revenue from operations|assets|borrowings|controlling interest|labour code|wage code|working capital|other (?:current|provisions)|total expenses|minority|roce|return on (?:capital|equity)|roe\b)/i;
const named = new RegExp(asks.map((m) => m.find).join("|"), "i");
const lines = series(t), fit = (s) => (named.test(`${s.label} ${s.block} ${s.head}`) ? 2 : 0) + (s.yearly ? 0 : 1) + Math.min(s.points.length, 12) / 12 - (DULL.test(s.label) ? 3 : 0);
const shown = lines.filter((s) => fit(s) > 0).sort((a, b) => fit(b) - fit(a)).slice(0, 110);
const covered = (m) => shown.some((s) => !s.yearly && s.points.length >= 6 && new RegExp(m.find, "i").test(`${s.label} ${s.block}`));
const take = (id, label, text, why) => { out.push(`<<<${id} ${label} | ${why}>>>\n${text}`); used[id] = (used[id] || 0) + text.length; };

// 1. presentations: whole pages, best few per measure; newest eight quarters
for (const d of docs.filter((d) => d.kind === "Presentation").sort((a, b) => no(b.id) - no(a.id)).slice(0, 8)) {
  const pages = readFileSync(new URL(`${d.id}.txt`, raw), "utf8").split("\f"), pick = new Map();
  for (const m of asks.filter((x) => !covered(x))) {
    const re = new RegExp(m.find, "gi");
    pages.map((p, i) => [i, (p.match(re) || []).length * 3 * (digits(p) > 25 ? 1 : 0) + Math.min(digits(p) / 120, 2)]).filter((x) => x[1] > 3).sort((a, b) => b[1] - a[1]).slice(0, 1).forEach(([i]) => pick.set(i, [...(pick.get(i) || []), m.id]));
  }
  if (no(d.id) === Math.max(...docs.map((x) => no(x.id)))) pages.map((p, i) => [i, (p.match(MIXRE) || []).length]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([i]) => pick.set(i, [...(pick.get(i) || []), "mix"]));
  for (const [i, why] of [...pick].sort((a, b) => a[0] - b[0])) take(d.id, `page ${i + 1}`, tidy(pages[i]).slice(0, 3200), why.join(","));
}
// 2. calls: the sentences around each measure, where there is a number
for (const c of [...calls].sort((a, b) => no(b.id) - no(a.id)).slice(0, 8)) {
  const flat = readFileSync(new URL(`${c.id}.txt`, raw), "utf8").replace(/\s+/g, " "), cuts = [];
  for (const m of asks) {
    let n = 0;
    for (const h of flat.matchAll(new RegExp(m.find, "gi"))) {
      const a = Math.max(0, h.index - 160), b = Math.min(flat.length, h.index + 200), s = flat.slice(a, b);
      if (!/\d/.test(s.replace(/FY ?'?\d+|Q\d|20\d\d/g, ""))) continue;
      cuts.push([a, b]); if (++n >= 2) break;
    }
  }
  { let n = 0; for (const h of flat.matchAll(/\b(?:domestic|exports?|international|retail|segment)\b[^.]{0,40}\b(?:sales|revenues?|business|at|were|was|grew|contribut\w+)\b[^.]{0,60}\b(?:INR|Rs\.?|₹|crores?|million|%)/gi)) { cuts.push([Math.max(0, h.index - 160), Math.min(flat.length, h.index + 240)]); if (++n >= 4) break; } } // what each part of the business sold
  cuts.sort((x, y) => x[0] - y[0]);
  const joined = [];
  for (const [a, b] of cuts) { const l = joined.at(-1); if (l && a <= l[1]) l[1] = Math.max(b, l[1]); else joined.push([a, b]); }
  if (joined.length) take(c.id, "call", joined.map(([a, b]) => flat.slice(a, b)).join("\n...\n"), "passages");
}
// 3. annual report: the best pages for the mix, customers, share, capacity
for (const d of docs.filter((d) => d.kind === "Annual report")) {
  const pages = readFileSync(new URL(`${d.id}.txt`, raw), "utf8").split("\f"), pick = new Map();
  const best = (re, n, why) => pages.map((p, i) => [i, (p.match(re) || []).length * (digits(p) > 60 ? 1 : 0)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).slice(0, n).forEach(([i]) => pick.set(i, [...(pick.get(i) || []), why]));
  best(/disaggregat\w+|geographical information|revenue from external customers|revenue by geograph|10% or more/gi, 3, "mix");
  best(/market share/gi, 2, "market_share"); best(/capacity utili[sz]ation|installed capacity/gi, 1, "capacity"); best(/top (?:10|ten) customers?|single (?:external )?customer/gi, 1, "customers");
  for (const [i, why] of [...pick].sort((a, b) => a[0] - b[0])) take(d.id, `page ${i + 1}`, tidy(pages[i]).slice(0, 4500), why.join(","));
}
mkdirSync(new URL("work/", new URL("../../data/next/", import.meta.url)), { recursive: true });
// one Read holds about 62,000 characters; the oldest extracts give way first
function fitIn(list) { const room = 60000 - shown.reduce((a, s) => a + Math.min(say(s).length, 330) + 1, 0), rank = list.map((x, i) => [x.startsWith("<<<AR") ? 1 : /^<<<P/.test(x) ? 0.5 * i / list.length : 0.3 + i / list.length, i]).sort((a, b) => a[0] - b[0]), keep = new Set(); let n = 0; for (const [, i] of rank) { if (n + list[i].length > room) continue; n += list[i].length; keep.add(i); } return list.filter((_, i) => keep.has(i)).join("\n\n"); }
const ask = asks.map((m) => `- ${m.id}: ${m.name} [${m.unit || "count"}]`).join("\n");
// 4. pictures of chart pages for measures no quarterly line covers: the newest deck, and the one a year before for history
const decks = docs.filter((d) => d.kind === "Presentation" && !/b\d$/.test(d.id) && d.pages <= 130).sort((a, b) => no(b.id) - no(a.id)), newest = no(decks[0]?.id || ""), shots = new Map(), QP = /\b(?:[1-4]Q\s?'?(?:FY)?\s?'?\d\d|Q[1-4]\s?[-']?\s?'?(?:FY)?\s?'?(?:20)?\d\d|(?:Mar|Jun|Sep|Dec)[a-z]*\s?[-'’ ]{1,2}(?:20)?\d\d)\b/gi;
const latest = Math.max(...docs.map((d) => no(d.id)));
if (decks.length && latest - newest <= 1) for (const d of [decks[0], decks.find((x) => newest - no(x.id) >= 3)].filter(Boolean)) {
  const pages = readFileSync(new URL(`${d.id}.txt`, raw), "utf8").split("\f");
  for (const m of asks.filter((x) => !COMMON.includes(x) && !covered(x))) {
    const re = new RegExp(m.find, "gi"), best = pages.map((p, i) => { const q = new Set((p.match(QP) || []).map((x) => x.replace(/\W/g, "").toUpperCase())).size, h = (p.match(re) || []).length; return [i, q >= 4 && h ? Math.min(h, 5) + Math.min(q, 12) / 3 + (re.test(p.slice(0, 400)) ? 4 : 0) : 0]; }).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 2);
    for (const [i] of best) { const k = `${d.id}|${i + 1}`; (shots.get(k) || shots.set(k, []).get(k)).push(m.id); }
  }
}
const pics = [...shots].sort((a, b) => b[1].length - a[1].length).slice(0, 10).map(([k, why]) => { const [d, pg] = k.split("|"); return { d, pg: +pg, why, file: `data/next/work/shots/${t}-${d}-${pg}.png` }; });
mkdirSync(new URL("work/shots/", new URL("../../data/next/", import.meta.url)), { recursive: true });
for (const p of pics) { const out = fileURLToPath(new URL(`work/shots/${t}-${p.d}-${p.pg}`, new URL("../../data/next/", import.meta.url))); if (!existsSync(`${out}.png`)) execFileSync("pdftoppm", ["-f", p.pg, "-l", p.pg, "-singlefile", "-png", "-scale-to", "1500", fileURLToPath(new URL(`${p.d}.pdf`, raw)), out]); }
const text = `COMPANY ${t}, ${S.name || "general"}\nMEASURES\n${ask}\nMIXES ${Object.entries(MIX).map(([k, v]) => `${k}: ${v}`).join("; ")}\n\nPICTURES\n${pics.map((p) => `${p.file} = ${p.d} page ${p.pg} | ${p.why.join(", ")}`).join("\n")}\n\nLINES\n${shown.map((s) => say(s).slice(0, 330)).join("\n")}\n\nEXTRACTS\n${fitIn(out)}\n`;
writeFileSync(new URL(`work/${t}.series.json`, new URL("../../data/next/", import.meta.url)), JSON.stringify(lines));
writeFileSync(new URL(`work/${t}.pack.txt`, new URL("../../data/next/", import.meta.url)), text);
const all = [...docs.map((d) => d.id), ...calls.map((c) => c.id)].reduce((a, id) => { try { return a + readFileSync(new URL(`${id}.txt`, raw), "utf8").replace(/[ \t]+/g, " ").length; } catch { return a; } }, 0);
console.log(`${t} (${sec}): ${Math.round(text.length / 4000)}k tokens picked out of ${Math.round(all / 4000)}k, ${out.length} extracts`);
