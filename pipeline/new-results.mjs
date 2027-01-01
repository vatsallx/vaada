// node pipeline/new-results.mjs [--test T ...]   runs on GitHub (.github/workflows/results.yml), needs nothing but docs/
// A company with a page files its results: the new quarter's sales and profit go on the page within the hour.
// The new figure is used only when the same company's filing for the quarter before, read the same way, gives exactly what the page already shows.
// --test hides the newest quarter of T and checks that it comes back the same.
import { readFileSync, writeFileSync, existsSync } from "node:fs"; import { execFile } from "node:child_process"; import { promisify } from "node:util"; import { writeAll } from "./all.mjs";
const run = promisify(execFile), OUT = new URL("../docs/", import.meta.url), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => { for (let n = 0; ; n++) try { return (await run("curl", ["-sfL", "-m", "40", "-A", "vaada/0.1", u], { maxBuffer: 6e7 })).stdout; } catch (e) { if (n === 2) throw e; await sleep(4000 * (n + 1)); } };
const M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const when = (s) => { const [d, m, y] = s.toUpperCase().split("-"); return `${y}-${String(M.indexOf(m.slice(0, 3)) + 1).padStart(2, "0")}-${d}`; };
const name = (iso) => { const y = +iso.slice(0, 4), m = +iso.slice(5, 7), q = { 3: 4, 6: 1, 9: 2, 12: 3 }[m]; return q ? `Q${q}FY${String((m > 3 ? y + 1 : y) % 100).padStart(2, "0")}` : ""; };
const order = (p) => +p.slice(4) * 4 + +p[1], crore = (v) => Math.round(Number(v) / 1e5) / 100;
const LIST = "https://www.nseindia.com/api/integrated-filing-results?index=equities&type=Integrated%20Filing-%20Financials";

export function figures(x, end) { // the quarter alone, the company as a whole: same reading as pipeline/company/nse.mjs
  const ctx = {}; for (const c of x.matchAll(/<(?:\w+:)?context id="([^"]+)">([\s\S]*?)<\/(?:\w+:)?context>/g)) { const a = c[2].match(/startDate>([\d-]+)/)?.[1], z = c[2].match(/endDate>([\d-]+)/)?.[1]; ctx[c[1]] = a && z === end && (Date.parse(z) - Date.parse(a)) / 864e5 < 100 && !/Member|explicitMember|typedMember/.test(c[2]); }
  const top = (...tags) => { for (const tag of tags) { const hit = [...x.matchAll(new RegExp(`<[\\w-]+:${tag}\\s[^>]*?contextRef="([^"]+)"[^>]*>([^<]*)<`, "g"))].find((m) => ctx[m[1]]); if (hit && hit[2].trim() !== "") return crore(hit[2]); } return null; };
  return { sales: top("RevenueFromOperations", "InterestEarned", "Income"), profit: top("ProfitLossForPeriod", "ProfitLossForThePeriod", "ProfitLossForPeriodFromContinuingOperations") };
}
const same = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(0.1, Math.abs(b) * 0.0005);

// what a page needs, or why it stays as it is
export async function next(t, shown) {
  const last = shown.at(-1), rows = JSON.parse(await get(`${LIST}&symbol=${encodeURIComponent(t)}`)).data || [];
  const at = (p, con) => rows.filter((r) => r.xbrl && /\.xml/.test(r.xbrl) && r.qe_Date && name(when(r.qe_Date)) === p && (r.consolidated === "Consolidated") === con).map((r) => ({ url: r.xbrl, end: when(r.qe_Date), filed: when((r.broadcast_Date || r.creation_Date || "01-JAN-2000").slice(0, 11)) }))[0];
  const newest = rows.filter((r) => r.qe_Date).map((r) => name(when(r.qe_Date))).filter(Boolean).sort((a, b) => order(a) - order(b)).at(-1);
  if (!newest || order(newest) <= order(last.period)) return { why: "nothing newer" };
  if (order(newest) !== order(last.period) + 1) return { why: `a gap: ${last.period} to ${newest}` };
  for (const con of [true, false]) { // the basis the page is on
    const was = at(last.period, con), now = at(newest, con); if (!was || !now) continue;
    const a = figures(await get(was.url), was.end); if (!same(a.sales, last.sales) || !same(a.profit, last.profit)) continue;
    const b = figures(await get(now.url), now.end);
    if (!(b.sales > 0) || !Number.isFinite(b.profit)) return { why: "figures missing in the filing" };
    if (b.sales > last.sales * 2.5 || b.sales < last.sales * 0.4) return { why: `sales ${last.sales} to ${b.sales}: left for a person to see` };
    return { add: { period: newest, sales: b.sales, profit: b.profit, auto: now.url, filed: now.filed } };
  }
  return { why: "the last quarter does not match either filing" };
}

const file = (t) => new URL(`view/${encodeURIComponent(t)}.json`, OUT), load = (t) => JSON.parse(readFileSync(file(t), "utf8"));
if (process.argv[2] === "--test") {
  let good = 0, bad = 0; const why = {};
  for (const t of process.argv.slice(3)) {
    try { const q = load(t).quarters, r = await next(t, q.slice(0, -1)), z = q.at(-1);
      if (!r.add) { (why[r.why.replace(/[\d.]+ to [\d.]+/, "")] ||= []).push(t); } else if (r.add.period === z.period && same(r.add.sales, z.sales) && same(r.add.profit, z.profit)) good++; else { bad++; console.log("WRONG", t, r.add, z); }
    } catch (e) { (why.failed ||= []).push(t); } await sleep(500);
  }
  console.log(`came back the same ${good}, wrong ${bad}, left alone`, JSON.stringify(why));
} else {
  const ours = new Set(JSON.parse(readFileSync(new URL("data/index.json", OUT), "utf8")).filter((c) => c.view).map((c) => c.ticker));
  const dmy = (d) => d.toISOString().slice(0, 10).split("-").reverse().join("-"), to = new Date(), from = new Date(to - 3 * 864e5), filed = new Set();
  for (let p = 1, n = 1; p <= n && p < 40; p++) { const d = JSON.parse(await get(`${LIST}&from_date=${dmy(from)}&to_date=${dmy(to)}&size=200&page=${p}`)); n = Math.ceil(d.totalCount / 200); for (const r of d.data) if (ours.has(r.symbol)) filed.add(r.symbol); await sleep(700); }
  let done = 0;
  for (const t of filed) {
    try { const v = load(t), r = await next(t, v.quarters); if (r.add) { v.quarters.push(r.add); v.filed = [r.add.period, r.add.filed]; while (v.quarters.length > 12) v.quarters.shift(); writeFileSync(file(t), JSON.stringify(v)); done++; } console.log(t, r.add ? `${r.add.period} sales ${r.add.sales} profit ${r.add.profit}` : r.why); } catch (e) { console.log(t, "FAILED", String(e.message).slice(0, 80)); }
    await sleep(700);
  }
  if (done) writeAll(OUT);
  console.log(`${filed.size} of ours filed in the last three days, ${done} pages updated`);
}
