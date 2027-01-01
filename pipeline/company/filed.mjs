// the day each company's newest quarter reached the exchange: data/next/filed.json {T:[quarter, date]}
import { readFileSync, writeFileSync, existsSync } from "node:fs"; import { execFile } from "node:child_process"; import { promisify } from "node:util"; const run = promisify(execFile);
const F = "data/next/filed.json", out = existsSync(F) ? JSON.parse(readFileSync(F)) : {}, M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const iso = (s) => { const [d, m, y] = s.slice(0, 11).toUpperCase().split("-"); return `${y}-${String(M.indexOf(m.slice(0, 3)) + 1).padStart(2, "0")}-${d}`; };
const q = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7), k = { 3: 4, 6: 1, 9: 2, 12: 3 }[m]; return k ? `Q${k}FY${String((m > 3 ? y + 1 : y) % 100).padStart(2, "0")}` : ""; };
for (const t of JSON.parse(readFileSync("data/next/ready.json"))) {
  const last = JSON.parse(readFileSync(`data/next/view/${t}.json`)).quarters.at(-1).period; if (out[t]?.[0] === last) continue;
  try { const r = JSON.parse((await run("curl", ["-sfL", "-m", "40", "-A", "vaada/0.1", `https://www.nseindia.com/api/integrated-filing-results?index=equities&symbol=${encodeURIComponent(t)}&type=Integrated%20Filing-%20Financials`], { maxBuffer: 3e7 })).stdout).data.filter((x) => q(iso(x.qe_Date)) === last && (x.broadcast_Date || x.creation_Date)).map((x) => iso(x.broadcast_Date || x.creation_Date)).sort(); if (r[0]) out[t] = [last, r[0]]; else console.log("none", t, last); } catch { console.log("failed", t); }
  await new Promise((r) => setTimeout(r, 400));
}
writeFileSync(F, JSON.stringify(out)); console.log(Object.keys(out).length);
