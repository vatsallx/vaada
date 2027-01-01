// node pipeline/company/due.mjs : which companies with a page have filed a newer quarter than the page shows, and what each still needs.
// Asks NSE only about companies that are behind, so most days it asks nothing at all. Writes data/next/updates.json.
import { readFileSync, writeFileSync, existsSync } from "node:fs"; import { execFile } from "node:child_process"; import { promisify } from "node:util"; const run = promisify(execFile);
import { screenerPage, parseFinancials } from "../screener.mjs"; import { pageId } from "../financials.mjs";
const at = (p) => new URL(p, new URL("../../data/next/", import.meta.url)), load = (p, or) => (existsSync(at(p)) ? JSON.parse(readFileSync(at(p), "utf8")) : or);
const order = (p) => { const m = /^Q([1-4])FY(\d\d)$/.exec(p || ""); return m ? +m[2] * 4 + +m[1] - 4 : -1; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = new Date(process.argv[2] || Date.now()), M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// the quarter that ended last: in January to March that is October to December, Q3
const m = now.getUTCMonth(), y = now.getUTCFullYear(), q = [3, 3, 3, 4, 4, 4, 1, 1, 1, 2, 2, 2][m], last = `Q${q}FY${String((m >= 6 ? y + 1 : y) % 100).padStart(2, "0")}`;
const named = (d) => { const [, mon, yy] = d.toUpperCase().split("-"), k = { MAR: 4, JUN: 1, SEP: 2, DEC: 3 }[mon.slice(0, 3)]; return k ? `Q${k}FY${String((M.indexOf(mon.slice(0, 3)) > 2 ? +yy + 1 : +yy) % 100).padStart(2, "0")}` : ""; };
const state = load("updates.json", {}), days = (d) => (now - Date.parse(d)) / 864e5; let asked = 0, failed = 0;
const behind = load("ready.json", []).filter((t) => order(load(`view/${t}.json`)?.quarters?.at(-1)?.period) < order(last));
const ask = async (t) => {
  const shown = load(`view/${t}.json`)?.quarters?.at(-1)?.period;
  // a company that files nothing with NSE (MCX): the newest quarter on its Screener page
  if (!load(`nse/${t}.json`)?.quarters.length) { asked++; try { const h = parseFinancials(t, await screenerPage(pageId(t))).tables.quarters.periods.at(-1), [mon, yy] = h.split(" "), newest = named(`-${mon}-${yy.slice(-2)}`); if (order(newest) > order(shown) && state[t]?.quarter !== newest) state[t] = { quarter: newest, filed: now.toISOString().slice(0, 10) }; } catch { failed++; } return; }
  let rows = null; for (let go = 0; go < 2 && !rows; go++) { try { rows = JSON.parse((await run("curl", ["-sfL", "-m", "40", "-A", "vaada/0.1", `https://www.nseindia.com/api/integrated-filing-results?index=equities&symbol=${encodeURIComponent(t)}&type=Integrated%20Filing-%20Financials`], { maxBuffer: 3e7 })).stdout).data || []; } catch { await sleep(3000); } }
  asked++; if (!rows) { failed++; return; } await sleep(700);
  const newest = rows.map((r) => named(r.qe_Date)).sort((a, b) => order(a) - order(b)).at(-1);
  if (order(newest) > order(shown) && state[t]?.quarter !== newest) state[t] = { quarter: newest, filed: now.toISOString().slice(0, 10) };
};
for (let i = 0; i < behind.length; i += 4) await Promise.all(behind.slice(i, i + 4).map(ask)); // four at a time
// the page is read again once the company's presentation or press release for the quarter is in, or five days after the results if none comes
const numbers = [], read = [], wait = [];
for (const [t, s] of Object.entries(state)) {
  if (s.read) continue; if (!s.numbers) { numbers.push(t); continue; }
  const docs = load(`../raw/${t}/docs.json`, []); (docs.some((d) => d.id === `P${s.quarter}` || d.id === `R${s.quarter}`) || days(s.filed) >= 5 ? read : wait).push(t);
}
writeFileSync(at("updates.json"), JSON.stringify(state, null, 1));
console.log(`quarter ${last}: asked about ${asked}${failed ? `, ${failed} did not answer` : ""}\nNUMBERS ${numbers.join(" ")}\nREAD ${read.join(" ")}\nWAIT ${wait.join(" ")}`);
