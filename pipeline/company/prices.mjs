// node pipeline/company/prices.mjs
// One NSE file per week, Friday's close (or the last trading day before it), for every company at once. Three years. Skips what it has.
import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const D = new URL("../prices/", new URL("../../data/next/", import.meta.url)); mkdirSync(D, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let d = new Date(); d.setUTCHours(0, 0, 0, 0);
let got = 0, miss = 0;
const stop = new Date(d); stop.setUTCFullYear(stop.getUTCFullYear() - 3);
d.setUTCDate(d.getUTCDate() - 1);
for (; d > stop; ) {
  let day = new Date(d), ok = false;
  for (let k = 0; k < 5 && !ok; k++, day.setUTCDate(day.getUTCDate() - 1)) {
    if ([0, 6].includes(day.getUTCDay())) continue;
    const iso = day.toISOString().slice(0, 10), f = new URL(`${iso}.csv`, D);
    if (existsSync(f)) { ok = true; break; }
    const [y, m, dd] = iso.split("-");
    let body = "";
    try { body = execFileSync("curl", ["-sfL", "-m", "40", "-A", "vaada/0.1", `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${dd}${m}${y}.csv`], { maxBuffer: 3e7 }).toString(); } catch {}
    await sleep(600);
    if (/^SYMBOL/.test(body)) { writeFileSync(f, body.split("\n").map((l) => l.split(",").map((x) => x.trim())).filter((c) => ["SYMBOL", "EQ", "BE", "SM", "ST", "BZ"].includes(c[0] === "SYMBOL" ? "SYMBOL" : c[1])).map((c) => `${c[0]},${c[3]},${c[8]}`).join("\n")); ok = true; got++; }
  }
  if (!ok) { miss++; console.log("none near", d.toISOString().slice(0, 10)); if (miss > 6) break; }
  if (d.getUTCDay() !== 5) { while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1); } else d.setUTCDate(d.getUTCDate() - 7);
}
console.log(`done: ${got} new weeks, ${miss} missing`);
