// node pipeline/company/weekly.mjs : the last close, the price line and everything that hangs on the price, for every company with a page. Once a week.
import { readFileSync } from "node:fs"; import { execFile } from "node:child_process"; import { promisify } from "node:util"; import { fileURLToPath } from "node:url";
const run = promisify(execFile), at = (p) => new URL(p, new URL("../../data/next/", import.meta.url)), load = (p) => JSON.parse(readFileSync(at(p), "utf8")), go = async (f, ...a) => (await run("node", [fileURLToPath(new URL(f, import.meta.url)), ...a], { maxBuffer: 1e8, timeout: 300000 })).stdout.trim().split("\n").at(-1);
console.log(await go("prices.mjs"));
const list = load("ready.json"), split = [], bad = []; let i = 0, done = 0;
await Promise.all([1, 2, 3, 4].map(async () => { while (i < list.length) { const t = list[i++]; try {
  await go("nse.mjs", t, "--prices");
  // shares were split since the last look at the company: its value per share must be read afresh first
  if (load(`nse/${t}.json`).steps.some((s) => s.date > load(`snap/${t}.json`).at && s.date <= new Date().toISOString().slice(0, 10))) { split.push(t); continue; }
  await go("build.mjs", t, "numbers"); done++;
} catch (e) { bad.push(`${t} ${String(e.stderr || e.message).split("\n").find((l) => /Error/.test(l)) || ""}`.slice(0, 140)); } } }));
console.log(`${done} of ${list.length} brought up to date${split.length ? `\nSPLIT, run update.mjs for: ${split.join(" ")}` : ""}${bad.length ? `\nFAILED\n${bad.join("\n")}` : ""}`);
