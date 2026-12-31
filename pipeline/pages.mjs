// node pipeline/pages.mjs file.pdf file.txt
// PDF to text, page by page. A page that is only a picture gives no text, and a promise on it would be lost
// without anyone noticing, so those pages are read with tesseract (brew install tesseract).
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });

export function pdfText(pdf, txt) {
  const pages = run("pdftotext", ["-layout", pdf, "-"]).split("\f");
  if (!pages.at(-1).trim()) pages.pop();
  const read = [], lost = [];
  const tmp = mkdtempSync(join(tmpdir(), "vaada-"));
  pages.forEach((text, i) => {
    if (text.trim().length >= 60) return;
    try {
      const img = join(tmp, String(i));
      run("pdftoppm", ["-r", "250", "-gray", "-png", "-singlefile", "-f", String(i + 1), "-l", String(i + 1), pdf, img]);
      const got = run("tesseract", [`${img}.png`, "-", "--psm", "4", "-c", "preserve_interword_spaces=1"]);
      if (got.trim().length >= 60) { pages[i] = got.replace(/\f/g, ""); read.push(i + 1); }
    } catch { lost.push(i + 1); }
  });
  rmSync(tmp, { recursive: true, force: true });
  writeFileSync(txt, pages.join("\f") + "\f");
  return { read, lost };
}

if (process.argv[1]?.endsWith("pages.mjs")) console.log(JSON.stringify(pdfText(process.argv[2], process.argv[3])));
