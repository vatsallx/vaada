// node pipeline/company/audit.mjs TICKER : writes work/T.audit.txt, every chart next to the page it came from, for a reader who did not fill the sheet.
import { readFileSync, writeFileSync, existsSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const t = process.argv[2], at = (p) => new URL(p, new URL("../../data/next/", import.meta.url)), load = (p) => JSON.parse(readFileSync(at(p), "utf8"));
const v = load(`view/${t}.json`), rev = load(`work/${t}.review.json`), docs = [...load(`../raw/${t}/docs.json`), ...load(`../raw/${t}/manifest.json`).calls.map((c) => ({ ...c, label: `${c.quarter} call` }))];
const pageOf = (p) => { const [u, n] = p.url.split("#page="), d = docs.find((x) => x.url === u); if (!d) return null; const all = readFileSync(at(`../raw/${t}/${d.id}.txt`), "utf8").split("\f"); return { id: `${d.id} page ${n || "-"}`, text: n ? all[+n - 1] || "" : all.join(" ") }; };
const shot = (p) => { const [u, n] = p.url.split("#page="), d = docs.find((x) => x.url === u); if (!d || !n) return ""; const f = `work/shots/${t}-${d.id}-${n}`, out = fileURLToPath(at(f)); if (!existsSync(`${out}.png`)) execFileSync("pdftoppm", ["-f", n, "-l", n, "-singlefile", "-png", "-scale-to", "1500", fileURLToPath(at(`../raw/${t}/${d.id}.pdf`)), out]); return ` | PICTURE data/next/${f}.png`; };
const tidy = (s) => s.replace(/[ \t]{2,}/g, "  ").replace(/\n\s*\n+/g, "\n").trim();
const out = [`COMPANY ${t}: ${v.about}\nSales last quarter: ₹${v.quarters.at(-1)?.sales} crore`];
for (const m of v.measures) {
  const groups = new Map(); for (const p of m.points) (groups.get(p.url) || groups.set(p.url, []).get(p.url)).push(p);
  const best = [...groups].sort((a, b) => b[1].length - a[1].length || 0), newest = m.points.at(-1).url, use = [...new Set([newest, best[0][0], ...best.filter(([, g]) => !g[0].quote).map(([u]) => u), ...best.map(([u]) => u)])].slice(0, 4);
  out.push(`\n##### ${m.id} | "${m.name}" | unit: ${m.unit || "count"} | note: ${m.note || "none"}\nSHOWN ${m.points.map((p) => `${p.period}=${p.value}`).join(" ")}`);
  for (const u of use) { const g = groups.get(u), pg = pageOf(g[0]); if (!pg) { out.push("SOURCE MISSING"); continue; }
    let text = pg.text; const q = g[0].quote && text.replace(/\s+/g, " ").indexOf(g[0].quote.slice(0, 40)); if (text.length > 1900) { const flat = tidy(text), words = (g[0].quote || "").split(" ").slice(0, 4).join(" "), i = flat.replace(/ +/g, " ").indexOf(words); text = i > 600 ? flat.slice(0, 400) + "\n...\n" + flat.slice(Math.max(0, i - 500), i + 1100) : flat; }
    out.push(`--- ${pg.id}, gives ${g.map((p) => p.period).join(" ")}${g[0].quote ? ` | line: ${g[0].quote.slice(0, 220)}` : ` | read from a chart${shot(g[0])}`}\n${tidy(text).slice(0, 1900)}`); }
  const left = [...groups].filter(([u]) => !use.includes(u)); if (left.length) out.push("--- the other quarters come from these lines\n" + left.map(([u, g]) => `${g.map((p) => `${p.period}=${p.value}`).join(" ")} | ${pageOf(g[0])?.id || "?"} | ${g[0].quote ? g[0].quote.slice(0, 200) : `read from a chart${shot(g[0])}`}`).join("\n"));
}
// a split: the line each part was read from, then the page around those lines
const sheet = load(`work/${t}.sheet.json`), low = (x) => x.toLowerCase().trim();
function around(m, text) {
  const x = Object.values(sheet.mix || {}).find((k) => k.parts?.length && k.parts.filter((p) => m.parts.some((q) => low(q.name) === low(p.name))).length >= Math.min(k.parts.length, m.parts.length) - 1);
  if (!x) return tidy(text).slice(0, 1900);
  const lines = tidy(text).split("\n"), flat = (l) => l.replace(/\s+/g, " "), marks = [...x.parts, x.total].filter((p) => p?.quote).map((p) => flat(p.quote).slice(0, 22)), near = new Set();
  lines.forEach((l, i) => { if (marks.some((k) => flat(l).includes(k))) for (let j = i - 4; j <= i + 2; j++) near.add(j); });
  return `READ FROM: ${[...x.parts, x.total && { name: "TOTAL", ...x.total }].filter(Boolean).map((p) => `${p.name}=${p.value} "${p.quote || ""}"`).join("; ")}\nPAGE\n${near.size ? [...lines.slice(0, 3), "...", ...lines.filter((_, i) => near.has(i))].join("\n").slice(0, 3200) : tidy(text).slice(0, 1900)}`;
}
for (const m of v.mix.filter((x) => !/results filing$/.test(x.label || ""))) { const pg = pageOf(m); out.push(`\n##### mix | "${m.title}" ${m.period} | ${m.parts.map((p) => `${p.name} ${p.value}%`).join(", ")}\n--- ${pg ? `${pg.id}\n${around(m, pg.text)}` : m.label}`); }
if (rev.odd.length + rev.clash.length) out.push(`\n##### LOOK HARDER AT\n${[...rev.odd, ...rev.clash].join("\n")}`);
writeFileSync(at(`work/${t}.audit.txt`), out.join("\n")); writeFileSync(at(`work/${t}.audit.json`), JSON.stringify({ print: rev.print })); console.log(t, v.measures.length, "measures", Math.round(out.join("\n").length / 1000) + "k characters");
