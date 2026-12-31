// node pipeline/queue.mjs WANTED T1 T2 ...
// Downloads calls for a list of companies until WANTED of them have at least four readable ones. Writes data/queue.json.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../", import.meta.url)), OUT = ROOT + "data/queue.json";
const [wanted, ...list] = process.argv.slice(2);
const known = new Set(JSON.parse(readFileSync(ROOT + "web/data/tickers.json", "utf8")).map((t) => t[0]));
const q = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { ready: [], skipped: {} };
for (const t of list) {
  if (q.ready.length >= +wanted) break;
  if (q.ready.includes(t) || q.skipped[t] || existsSync(`${ROOT}data/work/${t}/verdicts.json`)) continue;
  if (!known.has(t)) { q.skipped[t] = "not in the list"; continue; }
  try {
    const m = `${ROOT}data/raw/${t}/manifest.json`;
    if (!existsSync(m)) execFileSync("node", ["pipeline/fetch.mjs", t], { cwd: ROOT, timeout: 240000, stdio: "pipe" });
    const calls = JSON.parse(readFileSync(m, "utf8")).calls, good = calls.filter((c) => c.quality !== "poor");
    const last = calls.at(-1)?.callDate || "";
    if (good.length === calls.length && good.length >= 4 && last >= "2026-07-01") q.ready.push(t);
    else q.skipped[t] = `${good.length} of ${calls.length} readable, last ${last}`;
  } catch (e) { q.skipped[t] = String(e.stderr || e.message).trim().split("\n").at(-1).slice(0, 120); }
  writeFileSync(OUT, JSON.stringify(q, null, 1));
  console.log(`${t}: ${q.ready.includes(t) ? "ready" : q.skipped[t]} (${q.ready.length})`);
}
writeFileSync(OUT, JSON.stringify(q, null, 1));
console.log(`done: ${q.ready.length} ready, ${Object.keys(q.skipped).length} skipped`);
