// (preview T: local look only; delete public.json afterwards)
// The people behind a company, from data/next/people/T/people.json (people.md) to the page.
//   node pipeline/company/people.mjs check T…   every quote must be where the reader says it is; lists what a person must look at
//   node pipeline/company/people.mjs build T…   writes public.json, only if verdict.json approves exactly this people.json
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
const [mode, ...list] = process.argv.slice(2), ROOT = new URL("../../data/", import.meta.url);
const text = (p) => readFileSync(new URL(p, ROOT), "utf8"), flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
function files(dir) { return readdirSync(dir).flatMap((f) => { const p = `${dir}/${f}`; return statSync(p).isDirectory() ? files(p) : [p]; }); }
for (const T of list) {
  const D = `next/people/${T}/`, raw = text(`${D}people.json`), d = JSON.parse(raw), print = createHash("sha1").update(raw).digest("hex").slice(0, 12);
  const ar = text(`raw/${T}/AR26.txt`).split("\n"), held = files(new URL(D, ROOT).pathname.replace(/\/$/, "").replace(/%20/g, " ")).filter((f) => /\.(txt|html?|md)$/.test(f) && !/\/ar\.txt$/.test(f)).map((f) => flat(readFileSync(f, "utf8")));
  const bad = [], look = []; let n = 0;
  const walk = (x, at) => {
    if (Array.isArray(x)) return x.forEach((y, i) => walk(y, `${at}[${y?.name || i}]`));
    if (!x || typeof x !== "object") return;
    if ("quote" in x || "src" in x) {
      n++; const q = flat(x.quote || ""), m = /^AR26:(\d+)/.exec(x.src || "");
      if (q.length < 8 || !x.src) bad.push(`${at}: no quote or source`);
      else if (m) { if (!flat(ar.slice(Math.max(0, m[1] - 41), +m[1] + 60).join(" ")).includes(q)) look.push(`${at}: not word for word near ${x.src}: "${x.quote.slice(0, 90)}"`); }
      else if (!/^https:\/\//.test(x.src)) bad.push(`${at}: source is not a link`);
      else if (!held.some((h) => h.includes(q))) look.push(`${at}: not in a saved file: ${x.src}`);
    }
    for (const [k, y] of Object.entries(x)) walk(y, `${at}.${k}`);
  };
  walk(d.people, "people"); walk(d.changes, "changes"); walk(d.cases, "cases"); walk(d.auditor, "auditor");
  if (mode === "check") { console.log(`${T} ${print}: ${d.people.length} people, ${d.changes.length} changes, ${d.cases.length} cases, ${n} facts; ${bad.length} bad, ${look.length} to look at`); [...bad, ...look].forEach((b) => console.log("  " + b)); continue; }
  const v = existsSync(new URL(`${D}verdict.json`, ROOT)) ? JSON.parse(text(`${D}verdict.json`)) : {};
  if (mode !== "preview" && (v.print !== print || v.ok !== true || bad.length)) { console.log(`${T} NOT built: ${bad.length ? "facts without proof" : "not approved as it stands"}`); continue; }
  const report = JSON.parse(text(`${D}reports.json`)).data.find((r) => r.toYr === "2026")?.fileName;
  const link = (s) => (s.startsWith("AR26") ? report : s), name = (s) => (s.startsWith("AR26") ? "Annual report 2026" : /sci\.gov\.in/.test(s) ? "Supreme Court of India" : /sebi\.gov\.in/.test(s) ? "SEBI order" : /prospectus/i.test(s) ? "Prospectus" : /nse(archives|india)|bseindia/.test(s) ? "Exchange filing" : new URL(s).hostname.replace(/^www\./, ""));
  const cite = (x) => x && Object.fromEntries(Object.entries(x).filter(([k]) => k !== "src").map(([k, y]) => [k, Array.isArray(y) ? y.map((z) => (z && typeof z === "object" ? cite(z) : z)) : y && typeof y === "object" ? cite(y) : y]).concat(x.src ? [["url", link(x.src)], ["label", name(x.src)]] : []));
  writeFileSync(new URL(`${D}public.json`, ROOT), JSON.stringify({ people: d.people.map(cite), changes: d.changes.map(cite), cases: d.cases.map(cite), auditor: cite(d.auditor) }));
  console.log(`${T} built`);
}
