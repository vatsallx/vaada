// node pipeline/company/more.mjs TICKER : filings the usual sources miss, from NSE: quarter-end monthly sales, results press releases and presentations. Last 12 quarters. Run after filing.mjs.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const t = process.argv[2], at = (p) => fileURLToPath(new URL(`../../data/raw/${t}/${p}`, import.meta.url));
const curl = (a) => execFileSync("curl", ["-sfL", "-m", "90", "-A", "vaada/0.1", ...a], { maxBuffer: 1e8 });
const all = JSON.parse(curl([`https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=${encodeURIComponent(t)}`]).toString());
const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], docs = JSON.parse(readFileSync(at("docs.json"), "utf8")), got = [];
for (const x of all) {
  if (!/\.pdf$/i.test(x.attchmntFile || "")) continue;
  const [dd, mon, y] = x.an_dt.slice(0, 11).split("-"), m = M.indexOf(mon), q = [3, 3, 3, 4, 4, 4, 1, 1, 1, 2, 2, 2][m], fy = (m >= 6 ? +y + 1 : +y) % 100, age = fy * 4 + q; if (age < 24 * 4 + 3) continue;
  const text = x.attchmntText || "", first = m % 3 === 0 && +dd <= 7;
  const kind = first && (/monthly business/i.test(x.desc) || /\bsales\b.*month|month.*\bsales\b/i.test(text)) ? ["M", "Sales", "sales update"] : /investor presentation/i.test(x.desc) ? ["P", "Presentation", "presentation"] : /press release/i.test(x.desc) && /result|financial statement|quarter/i.test(text) && !first ? ["R", "Release", "press release"] : null;
  if (!kind) continue; const id = `${kind[0]}Q${q}FY${fy}`; if (docs.some((d) => d.id === id) || got.includes(id)) continue;
  if (!existsSync(at(`${id}.pdf`))) try { curl(["-o", at(`${id}.pdf`), x.attchmntFile]); } catch { continue; }
  try { execFileSync("pdftotext", ["-layout", at(`${id}.pdf`), at(`${id}.txt`)], { stdio: "ignore" }); } catch { continue; }
  const pages = +/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [at(`${id}.pdf`)], { stdio: ["ignore", "pipe", "ignore"] }).toString())?.[1] || 1;
  got.push(id); docs.push({ id, kind: kind[1], label: `Q${q} FY${fy} ${kind[2]}`, date: `${y}-${String(m + 1).padStart(2, "0")}-${dd}`, url: x.attchmntFile, pages });
}
writeFileSync(at("docs.json"), JSON.stringify(docs, null, 1)); console.log(t, got.map((id) => `${id}:${readFileSync(at(`${id}.txt`)).length}`).join(" ") || "nothing new");
