// node pipeline/company/basis.mjs : adds to saved responsibility reports whether they cover the parent alone or the whole group. Slowly, one at a time; safe to run again.
import { readFileSync, writeFileSync, readdirSync } from "node:fs"; import { execFileSync } from "node:child_process";
const dir = new URL("nse/", new URL("../../data/next/", import.meta.url)), get = (u) => execFileSync("curl", ["-sfL", "-m", "60", "-A", "vaada/0.1", u], { maxBuffer: 5e7 }).toString(); let n = 0, no = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".brsr.json"))) {
  const p = new URL(f, dir), d = JSON.parse(readFileSync(p, "utf8")), y = d.years?.[0]; if (!y || y.basis !== undefined) continue;
  try {
    const t = f.replace(".brsr.json", ""), r = JSON.parse(get(`https://www.nseindia.com/api/corporate-bussiness-sustainabilitiy?index=equities&symbol=${encodeURIComponent(t)}`)).data.find((r) => r.attachmentFile === y.url);
    y.basis = (get(r.xbrlFile).match(/:ReportingBoundary\s[^>]*>([^<]*)</)?.[1] || "").trim(); writeFileSync(p, JSON.stringify(d, null, 1)); n++;
  } catch { no++; }
  await new Promise((r) => setTimeout(r, 400));
}
console.log(n, "added", no, "failed");
