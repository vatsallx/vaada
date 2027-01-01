// node pipeline/company/update.mjs T ...        collect the new quarter for companies that have a page and put its sales, profit, price and owners on it at once
// node pipeline/company/update.mjs --read T ... note that the page has been read again and approved
import { readFileSync, writeFileSync, existsSync, unlinkSync, statfsSync } from "node:fs"; import { execFile } from "node:child_process"; import { promisify } from "node:util"; import { fileURLToPath } from "node:url";
const run = promisify(execFile), at = (p) => fileURLToPath(new URL(p, new URL("../../data/next/", import.meta.url))), load = (p, or) => (existsSync(at(p)) ? JSON.parse(readFileSync(at(p), "utf8")) : or), save = (p, x) => writeFileSync(at(p), JSON.stringify(x, null, 1));
const today = new Date().toISOString().slice(0, 10), mark = (t, x) => { const s = load("updates.json", {}); s[t] = { ...s[t], ...x }; save("updates.json", s); };
let args = process.argv.slice(2); if (args[0] === "--read") { for (const t of args.slice(1)) mark(t, { read: today }); process.exit(0); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (t, file, ...rest) => { const { stdout } = await run("node", [fileURLToPath(new URL(file, import.meta.url)), ...rest], { maxBuffer: 1e8, timeout: 900000 }); return stdout.trim().split("\n").at(-1); };
// what the page already cites keeps its name and address; only new documents are added
const keep = (was, now) => { const have = new Set(was.map((d) => d.id)), urls = new Set(was.map((d) => d.url)); return [...was, ...now.filter((d) => !have.has(d.id) && !urls.has(d.url))]; };
await go("", "prices.mjs").then((x) => console.log("prices", x), (e) => console.log("prices FAILED", e.message.slice(0, 120)));
for (const t of args) {
  if (statfsSync(at(".")).bavail * statfsSync(at(".")).bsize < 5e9) { console.log("STOPPED: under 5 GB of disk left"); break; }
  const D = `../raw/${t}/docs.json`, C = `../raw/${t}/manifest.json`, docs = load(D, []), calls = load(C, { calls: [] }), was = load(`view/${t}.json`)?.quarters.at(-1).period;
  try {
    await go(t, "tidy.mjs", "--back", t);
    for (const f of ["nse.mjs", "fetch.mjs", "filing.mjs", "more.mjs"]) for (let n = 1; ; n++) try { await go(t, f, t); break; } catch (e) { if (n === 3) throw new Error(`${f}: ${String(e.stderr || e.message).split("\n").find((l) => /Error/.test(l)) || ""}`); await sleep(30000 * n); }
    save(D, keep(docs, load(D, [])));
    try { await go(t, "../fetch.mjs", t, "6"); const now = load(C, { calls: [] }); save(C, { ...now, calls: keep(now.calls, calls.calls) }); } catch { save(C, calls); } // the transcript often comes days later
    await go(t, "ocr.mjs", t); if (existsSync(at(`work/${t}.pack.txt`))) unlinkSync(at(`work/${t}.pack.txt`)); await go(t, "pack.mjs", t);
    console.log(await go(t, "build.mjs", t, "numbers"));
    const q = load(`view/${t}.json`).quarters.at(-1).period, fresh = load(D).filter((d) => !docs.some((x) => x.id === d.id)).map((d) => d.id);
    if (q !== was) mark(t, { numbers: today }); console.log(`${t}: ${was} to ${q}; new documents ${fresh.join(" ") || "none"}`);
  } catch (e) { save(D, docs); save(C, calls); console.log(`FAILED ${t} ${e.message.slice(0, 200)}`); }
}
await go("", "filed.mjs").catch((e) => console.log("filed.mjs FAILED", e.message.slice(0, 120))); // the day each quarter came in, for Latest
