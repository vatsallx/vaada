// node pipeline/company/ocr.mjs TICKER : reads what is drawn rather than typed in the presentations, using the Mac's text recognition. Free, and done once.
// A page that is all picture is replaced by its reading; a typed page with a large picture in it gets the reading added at the end.
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, rmSync, existsSync } from "node:fs";
import { execFile } from "node:child_process"; import { promisify } from "node:util";
import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const run = promisify(execFile), t = process.argv[2], at = (p) => fileURLToPath(new URL(p, new URL("../../data/next/", import.meta.url))), J = at(`../raw/${t}/docs.json`);
if (!existsSync(at("ocr"))) await run("swiftc", ["-O", fileURLToPath(new URL("ocr.swift", import.meta.url)), "-o", at("ocr")]); // built once; needs a Mac
const all = JSON.parse(readFileSync(J, "utf8")), age = (d) => { const m = /Q(\d)FY(\d\d)/.exec(d.id); return +m[2] * 4 + +m[1]; }, decks = all.filter((d) => d.kind === "Presentation"), newest = Math.max(...decks.map(age));
// a second copy of the same deck, and decks more than two years older than the newest, are never shown: their pictures are not read
for (const d of decks) if (newest - age(d) > 8 || (/b\d$/.test(d.id) && decks.some((x) => x.id === d.id.replace(/b\d$/, "") && x.pages === d.pages))) d.ocr = 3;
const docs = decks.filter((d) => d.ocr !== 3 && d.pages <= 130), tmp = mkdtempSync(join(tmpdir(), "vaada-")), boxes = {}, jobs = [], text = new Map();
await Promise.all(docs.map(async (d) => {
  await run("pdftotext", ["-layout", at(`../raw/${t}/${d.id}.pdf`), at(`../raw/${t}/${d.id}.txt`)]); const pages = readFileSync(at(`../raw/${t}/${d.id}.txt`), "utf8").split("\f"); text.set(d.id, pages);
  const big = new Set((await run("pdfimages", ["-list", at(`../raw/${t}/${d.id}.pdf`)], { maxBuffer: 3e7 })).stdout.split("\n").slice(2).map((l) => l.trim().split(/\s+/)).filter((c) => c[2] === "image" && c[3] * c[4] > 250000 && c[3] / c[4] < 6).map((c) => +c[0]));
  for (let i = 0; i < pages.length - 1; i++) { const n = pages[i].replace(/\s/g, "").length; if (n < 150 || (n < 1500 && big.has(i + 1))) jobs.push({ d, i, add: n >= 150 }); }
}));
let next = 0; const total = jobs.length;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < jobs.length) {
    const { d, i, add } = jobs[next++], stem = `${d.id}-${i}`;
    await run("pdftoppm", ["-r", "150", "-f", String(i + 1), "-l", String(i + 1), "-png", at(`../raw/${t}/${d.id}.pdf`), join(tmp, stem)]);
    const [read, where = ""] = (await run(at("ocr"), [join(tmp, readdirSync(tmp).find((x) => x.startsWith(stem + "-")))], { maxBuffer: 1e7 })).stdout.replace(/\f/g, "").replace(/\b[0O]([1-4]) ?FY ?(\d\d)\b/g, "Q$1FY$2").split("\x1d"); // Q is often read as 0
    (boxes[d.id] ??= {})[i + 1] = where.trim().split("\n").map((l) => { const c = l.split(" "); return [...c.slice(0, 4).map(Number), c.slice(4).join(" ")]; });
    const p = text.get(d.id); p[i] = add ? `${p[i]}\n${read}` : read;
  }
}));
for (const d of docs) { writeFileSync(at(`../raw/${t}/${d.id}.txt`), text.get(d.id).join("\f")); d.ocr = 3; }
const B = at(`../raw/${t}/boxes.json`), before = existsSync(B) ? JSON.parse(readFileSync(B, "utf8")) : {}; if (total || !existsSync(B)) writeFileSync(B, JSON.stringify({ ...before, ...boxes }));
writeFileSync(J, JSON.stringify(all, null, 1)); rmSync(tmp, { recursive: true });
console.log(`${t}: read ${total} pictures`);
