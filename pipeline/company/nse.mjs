// node pipeline/company/nse.mjs TICKER [--prices]   --prices: only splits and the price line; quarters and owners stay as they are
// Everything a company files in machine-readable form, straight from NSE. No Screener, no model.
// Quarterly sales, profit and sales by segment; owners; splits and bonuses; and the weekly price line adjusted for them.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile), t = process.argv[2], E = encodeURIComponent(t);
const get = async (u) => (await run("curl", ["-sfL", "-m", "40", "-A", "vaada/0.1", u], { maxBuffer: 6e7 })).stdout;
const json = async (u) => { try { return JSON.parse(await get(u)); } catch { return null; } };
const N = "https://www.nseindia.com/api/", M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const when = (s) => { const [d, m, y] = s.toUpperCase().split("-"); return `${y}-${String(M.indexOf(m.slice(0, 3)) + 1).padStart(2, "0")}-${d}`; };
const name = (iso) => { const y = +iso.slice(0, 4), m = +iso.slice(5, 7), q = { 3: 4, 6: 1, 9: 2, 12: 3 }[m]; return q ? `Q${q}FY${String((m > 3 ? y + 1 : y) % 100).padStart(2, "0")}` : null; };
const crore = (v) => (v === undefined || v === "" ? null : Math.round(Number(v) / 1e5) / 100);

const old = process.argv[3] === "--prices" ? JSON.parse(readFileSync(new URL(`nse/${t}.json`, new URL("../../data/next/", import.meta.url)), "utf8")) : null;
const [fresh, older, acts, own] = old ? [null, null, await json(`${N}corporates-corporateActions?index=equities&symbol=${E}`), null] : await Promise.all([
  json(`${N}integrated-filing-results?index=equities&symbol=${E}&type=Integrated%20Filing-%20Financials`),
  json(`${N}corporates-financial-results?index=equities&symbol=${E}&period=Quarterly`),
  json(`${N}corporates-corporateActions?index=equities&symbol=${E}`),
  json(`${N}corporate-share-holdings-master?index=equities&symbol=${E}`),
]);
const files = [
  ...(fresh?.data || []).map((x) => ({ end: when(x.qe_Date), con: x.consolidated === "Consolidated", url: x.xbrl, at: x.broadcast_Date })),
  ...(older || []).map((x) => ({ end: when(x.toDate), con: x.consolidated === "Consolidated", url: x.xbrl, at: x.broadCastDate })),
].filter((x) => x.url && /\.xml/.test(x.url) && name(x.end));
const newest = files.map((f) => f.end).sort().at(-1);
const con = files.some((f) => f.con && f.end === newest); // one basis throughout, the one in use now
const byEnd = new Map(); for (const f of files) if (f.con === con && !byEnd.has(f.end)) byEnd.set(f.end, f);
const list = [...byEnd.values()].sort((a, b) => a.end.localeCompare(b.end)).slice(-12);

const quarters = old ? [...old.quarters] : [];
const read = async (f) => {
  let x; try { x = await get(f.url); } catch { return; }
  // contexts that are this quarter alone: about three months long and ending on the day
  const ctx = {}; for (const c of x.matchAll(/<(?:\w+:)?context id="([^"]+)">([\s\S]*?)<\/(?:\w+:)?context>/g)) { const a = c[2].match(/startDate>([\d-]+)/)?.[1], z = c[2].match(/endDate>([\d-]+)/)?.[1]; ctx[c[1]] = { ok: a && z === f.end && (Date.parse(z) - Date.parse(a)) / 864e5 < 100, member: /Member|explicitMember|typedMember/.test(c[2]) }; }
  const all = (tag) => [...x.matchAll(new RegExp(`<[\\w-]+:${tag}\\s[^>]*?contextRef="([^"]+)"[^>]*>([^<]*)<`, "g"))].filter((m) => ctx[m[1]]?.ok);
  const top = (...tags) => { for (const tag of tags) { const hit = all(tag).find((m) => !ctx[m[1]].member); if (hit) return crore(hit[2]); } return null; };
  const seg = all("DescriptionOfReportableSegment").map((m) => { const v = (tag) => crore(all(tag).find((r) => r[1] === m[1])?.[2]); return { name: m[2].replace(/&amp;/g, "&").trim(), sales: v("SegmentRevenue"), profit: v("SegmentProfitLossBeforeTaxAndFinanceCosts") ?? v("SegmentProfitBeforeTax") }; }).filter((s, i, a) => s.sales !== null && a.findIndex((z) => z.name.toLowerCase() === s.name.toLowerCase()) === i);
  quarters.push({ period: name(f.end), end: f.end, sales: top("RevenueFromOperations", "InterestEarned", "Income"), profit: top("ProfitLossForPeriod", "ProfitLossForThePeriod", "ProfitLossForPeriodFromContinuingOperations"), segments: seg, url: f.url });
};
for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(read)); // four at a time
quarters.sort((a, b) => a.end.localeCompare(b.end));

// splits and bonuses, as the number of shares one old share became
const steps = [];
for (const a of acts || []) {
  let k = 1; const s = a.subject || "";
  const b = s.match(/Bonus\s*(?:issue)?\s*(\d+)\s*:\s*(\d+)/i); if (b) k *= (+b[1] + +b[2]) / +b[2];
  const f = s.match(/(?:split|sub-?division)[\s\S]*?from[\s\S]*?R[es]\.?\s*(\d+)[\s\S]*?to[\s\S]*?R[es]\.?\s*(\d+)/i); if (f) k *= +f[1] / +f[2];
  if (k !== 1 && a.exDate !== "-") steps.push({ date: when(a.exDate), k, subject: s });
}
if (old && !acts) steps.push(...old.steps); // NSE did not answer: the splits known so far
const P = new URL("../prices/", new URL("../../data/next/", import.meta.url)), line = [];
for (const f of readdirSync(P).sort()) {
  const row = readFileSync(new URL(f, P), "utf8").match(new RegExp(`^${t.replace(/[&-]/g, "\\$&")},[^,]*,(.*)$`, "m"));
  if (!row) continue; const d = f.slice(0, 10);
  line.push([d, +(steps.filter((s) => s.date > d).reduce((v, s) => v / s.k, +row[1])).toFixed(2)]);
}
// a company that split off a large business: the older price was for a different company, so the line starts after the split
const cuts = acts ? acts.filter((a) => /de-?merger|spin.?off/i.test(a.subject || "") && a.exDate !== "-").map((a) => when(a.exDate)) : old?.cuts || [];
for (const c of cuts) { const i = line.findIndex((p) => p[0] >= c); if (i > 0 && line[i][1] / line[i - 1][1] < 0.85) line.splice(0, i); }
mkdirSync(new URL("nse/", new URL("../../data/next/", import.meta.url)), { recursive: true });
writeFileSync(new URL(`nse/${t}.json`, new URL("../../data/next/", import.meta.url)), JSON.stringify({ basis: old ? old.basis : con ? "consolidated" : "standalone", quarters, steps, cuts, prices: line }));
const jump = line.slice(1).map((p, i) => [p[0], p[1] / line[i][1]]).filter((x) => x[1] < 0.72 || x[1] > 1.4);
console.log(`${t}: ${quarters.length} quarters ${quarters[0]?.period} to ${quarters.at(-1)?.period}, segments ${quarters.at(-1)?.segments.length}, prices ${line.length}, splits ${JSON.stringify(steps.map((s) => [s.date, s.k]))}, jumps ${JSON.stringify(jump)}`);
