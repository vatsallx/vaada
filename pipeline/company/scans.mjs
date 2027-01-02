// node pipeline/company/scans.mjs TICKER ... : reads the pages of results filings that hold little or no text (scans, or print drawn as shapes) with the Mac's text recognition. Free, and done once a page. Needs the PDFs on disk.
import { readFileSync, writeFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs"; import { execFile } from "node:child_process"; import { promisify } from "node:util";
import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const run = promisify(execFile), at = (p) => fileURLToPath(new URL(p, new URL("../../data/next/", import.meta.url)));
for (const t of process.argv.slice(2)) {
  const J = at(`../raw/${t}/docs.json`); if (!existsSync(J)) continue;
  const all = JSON.parse(readFileSync(J, "utf8")), tmp = mkdtempSync(join(tmpdir(), "vaada-")), jobs = [], text = new Map();
  for (const d of all.filter((d) => ["Filing", "Release"].includes(d.kind) && !d.scanned)) { const f = at(`../raw/${t}/${d.id}`); if (!existsSync(`${f}.pdf`) || !existsSync(`${f}.txt`)) continue;
    const pages = readFileSync(`${f}.txt`, "utf8").split("\f"); text.set(d, pages); pages.slice(0, 40).forEach((p, i) => { if (i < pages.length - 1 && p.replace(/\s/g, "").length < 400) jobs.push({ d, i }); }); }
  let n = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (n < jobs.length) { const { d, i } = jobs[n++], stem = `${d.id}-${i}`;
    await run("pdftoppm", ["-r", "200", "-gray", "-f", String(i + 1), "-l", String(i + 1), "-png", at(`../raw/${t}/${d.id}.pdf`), join(tmp, stem)]);
    const read = (await run(at("ocr"), [join(tmp, readdirSync(tmp).find((x) => x.startsWith(stem + "-")))], { maxBuffer: 1e7 })).stdout.replace(/\f/g, "").split("\x1d")[0]; if (read.trim()) { const p = text.get(d); p[i] = p[i].replace(/\s/g, "").length < 80 ? read : `${p[i]}\n${read}`; } } }));
  for (const [d, pages] of text) { if (jobs.some((j) => j.d === d)) writeFileSync(at(`../raw/${t}/${d.id}.txt`), pages.join("\f")); d.scanned = true; }
  // docs.json may have been changed meanwhile, so only the mark is added
  const now = JSON.parse(readFileSync(J, "utf8")); for (const d of now) if ([...text.keys()].some((x) => x.id === d.id)) d.scanned = true; writeFileSync(J, JSON.stringify(now, null, 1)); rmSync(tmp, { recursive: true }); if (jobs.length) console.log(`${t}: read ${jobs.length} blank pages`);
}
