// node pipeline/company/all.mjs [TICKER ...] : fetch and prepare many companies. Three download at once, one has its pictures read at a time. Safe to stop and start again: finished steps are skipped.
import { readFileSync, writeFileSync, existsSync, readdirSync, appendFileSync, mkdirSync, statfsSync } from "node:fs";
import { execFile } from "node:child_process"; import { promisify } from "node:util"; import { fileURLToPath } from "node:url";
const run = promisify(execFile), at = (p) => fileURLToPath(new URL(p, new URL("../../data/next/", import.meta.url))), has = (p) => existsSync(at(p)), LOG = at("work/all.log");
mkdirSync(at("work"), { recursive: true });
const list = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(at("../../web/data")).filter((f) => /^[A-Z0-9&-]+\.json$/.test(f)).map((f) => f.slice(0, -5));
const say = (s) => { const l = `${new Date().toISOString().slice(11, 19)} ${s}`; console.log(l); appendFileSync(LOG, l + "\n"); };
const step = async (t, k, done) => { if (done()) return true; try { const { stdout } = await run("node", [fileURLToPath(new URL(`${k}.mjs`, import.meta.url)), t], { maxBuffer: 1e8, timeout: 900000 }); say(`${k} ${stdout.trim().split("\n").at(-1).slice(0, 260)}`); return true; } catch (e) { say(`FAILED ${k} ${t} ${String(e.stderr || e.message).trim().split("\n").find((l) => /Error|error/.test(l))?.slice(0, 200) || ""}`); return false; } };
const docs = (t) => (has(`../raw/${t}/docs.json`) ? JSON.parse(readFileSync(at(`../raw/${t}/docs.json`), "utf8")) : []);
// the last six call transcripts; a company that holds no calls gets an empty list
let line = Promise.resolve(); // Screener slows us down when asked in parallel, so calls are fetched one company at a time
const calls = (t) => (line = line.then(() => callsOf(t)));
const callsOf = async (t) => { const f = `../raw/${t}/manifest.json`; if (has(f)) return;
  for (let go = 1; go <= 3; go++) try { await run("node", [fileURLToPath(new URL("../fetch.mjs", import.meta.url)), t, "6"], { maxBuffer: 1e8, timeout: 600000 }); return say(`calls ${t}`); }
  catch (e) { if (e.code === 3) { writeFileSync(at(f), JSON.stringify({ ticker: t, calls: [] })); return say(`calls ${t}: none listed`); } if (go === 3) say(`FAILED calls ${t} ${String(e.stderr || e.message).split("\n").find((l) => /Error/.test(l))?.slice(0, 160) || ""}`); else await new Promise((r) => setTimeout(r, 20000 * go)); } };
const ready = []; let fetching = true, i = 0;
const fetcher = async () => { while (i < list.length) { const t = list[i++];
  if (statfsSync(at(".")).bavail * statfsSync(at(".")).bsize < 5e9) { say("STOPPED: under 5 GB of disk left"); return; }
  const ok = await step(t, "fetch", () => has(`snap/${t}.json`) && docs(t).length > 0);
  await Promise.all([step(t, "nse", () => has(`nse/${t}.json`)), step(t, "brsr", () => has(`nse/${t}.brsr.json`))]);
  if (ok) { await calls(t); await step(t, "filing", () => docs(t).some((d) => d.kind === "Filing")); await step(t, "more", () => docs(t).some((d) => ["Sales", "Release"].includes(d.kind))); if (docs(t).some((d) => d.kind === "Sales")) await step(t, "sales", () => has(`sales/${t}.json`)); await step(t, "scans", () => docs(t).every((d) => d.scanned || !["Filing", "Release"].includes(d.kind) || !has(`../raw/${t}/${d.id}.txt`))); ready.push(t); }
} };
const reader = async () => { while (fetching || ready.length) { const t = ready.shift(); if (!t) { await new Promise((r) => setTimeout(r, 1000)); continue; } await step(t, "ocr", () => docs(t).filter((d) => d.kind === "Presentation" && d.pages <= 130).every((d) => d.ocr)); await step(t, "pack", () => has(`work/${t}.pack.txt`)); } };
await Promise.all([Promise.all([fetcher(), fetcher(), fetcher()]).then(() => { fetching = false; }), reader()]);
say(`DONE ${list.length}`);
