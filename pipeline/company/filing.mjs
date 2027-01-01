// node pipeline/company/filing.mjs TICKER : the results filings themselves (press release and data sheet), last 8 quarters, from NSE. First 100 pages of each.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const t = process.argv[2], at = (p) => fileURLToPath(new URL(`../raw/${t}/${p}`, new URL("../../data/next/", import.meta.url)));
const curl = (a, o = {}) => execFileSync("curl", ["-sfL", "-m", "200", "-A", "vaada/0.1", ...a], { maxBuffer: 1e8, ...o });
const all = JSON.parse(curl([`https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=${encodeURIComponent(t)}`]).toString());
const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], docs = JSON.parse(readFileSync(at("docs.json"), "utf8")).filter((d) => d.kind !== "Filing"), seen = new Set();
for (const x of all) {
  if (seen.size >= 8) break;
  if (!/outcome of board|financial result/i.test(x.desc) || /clarification/i.test(x.desc) || !/result/i.test(x.attchmntText || "") && !/outcome of board/i.test(x.desc) || !/\.pdf$/i.test(x.attchmntFile || "")) continue;
  const [, mon, y] = x.an_dt.slice(0, 11).split("-"), m = M.indexOf(mon), q = [3, 3, 3, 4, 4, 4, 1, 1, 1, 2, 2, 2][m], fy = (m >= 6 ? +y + 1 : +y) % 100, id = `FQ${q}FY${fy}`;
  if (seen.has(id)) continue;
  if (Date.now() - Date.UTC(+y, m, 1) > 1096 * 864e5) break; // a company whose filings are scanned would otherwise send us years back
  if (!existsSync(at(`${id}.pdf`))) { try { curl(["-o", at(`${id}.pdf`), x.attchmntFile]); } catch { continue; } }
  try { execFileSync("pdftotext", ["-layout", "-l", "100", at(`${id}.pdf`), at(`${id}.txt`)], { stdio: "ignore" }); } catch { continue; }
  const body = readFileSync(at(`${id}.txt`), "utf8"); if (!/quarter/i.test(body) || body.length < 3000) continue;
  seen.add(id); docs.push({ id, kind: "Filing", label: `Q${q} FY${fy} results filing`, date: `${y}-${String(m + 1).padStart(2, "0")}-${x.an_dt.slice(0, 2)}`, url: x.attchmntFile });
}
writeFileSync(at("docs.json"), JSON.stringify(docs, null, 1)); console.log(t, [...seen].join(" "));
