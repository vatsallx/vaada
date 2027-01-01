// node pipeline/company/approve.mjs T... : rebuild with the checker's verdict and, only if it judged exactly these numbers (or there was nothing to judge), list the company for publishing.
import { existsSync, readFileSync, writeFileSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(p, new URL("../../data/next/", import.meta.url))), load = (p) => JSON.parse(readFileSync(at(p), "utf8")), ready = new Set(existsSync(at("ready.json")) ? load("ready.json") : []);
for (const t of process.argv.slice(2)) {
  // without its PDFs a page would be rebuilt with fewer numbers, so stop before that
  const away = (existsSync(at(`../raw/${t}/docs.json`)) ? load(`../raw/${t}/docs.json`) : []).filter((d) => d.url && !existsSync(at(`../raw/${t}/${d.id}.pdf`))).length;
  if (away) { console.log(`  NOT TOUCHED ${t}: ${away} PDFs are not on disk, run tidy.mjs --back ${t} first`); continue; }
  try { console.log(execFileSync("node", [fileURLToPath(new URL("build.mjs", import.meta.url)), t], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()); } catch { console.log(`${t}: BUILD FAILED`); continue; }
  const r = load(`work/${t}.review.json`), v = load(`view/${t}.json`), nothing = !v.measures.length && !v.mix.some((m) => !/results filing$/.test(m.label || ""));
  const whole = v.about && v.prices?.length >= 8 && v.quarters?.filter((q) => Number.isFinite(q.sales) && Number.isFinite(q.profit)).length >= 4 && v.ratios?.length >= 4 && v.owners && !/NaN|undefined/.test(JSON.stringify(v));
  if ((r.judged || nothing) && whole) ready.add(t); else { ready.delete(t); console.log(`  NOT READY ${t}: ${r.judged || nothing ? "" : "no matching verdict "}${whole ? "" : "page incomplete: " + [["about", v.about], ["prices", v.prices?.length >= 8], ["quarters", v.quarters?.filter((q) => Number.isFinite(q.sales) && Number.isFinite(q.profit)).length >= 4], ["ratios", v.ratios?.length >= 4], ["owners", v.owners]].filter((x) => !x[1]).map((x) => x[0]).join(", ")}`); }
}
writeFileSync(at("ready.json"), JSON.stringify([...ready].sort())); console.log(ready.size, "ready");
