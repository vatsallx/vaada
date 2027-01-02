// A company's timeline, from data/next/timeline/T/events.json (timeline.md) to the page.
//   node pipeline/company/timeline.mjs check T…   every quote must be in the filing it names
//   node pipeline/company/timeline.mjs build T…   writes public.json, only if verdict.json approves exactly this events.json
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const [mode, ...list] = process.argv.slice(2), ROOT = new URL("../../data/next/", import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), "utf8"), flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
// rupees printed in millions are shown in crore: ten million to the crore
const inMillions = (text, num) => { const d = (num.split(".")[1] || "").length; return [...text.matchAll(/\d+(?:\.\d+)?/g)].some((m) => +m[0] >= 10 && (+m[0] / 10).toFixed(d) === num); };
const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"], say = (n) => words[n] || n;
// bonus shares and splits, from the exchange's own list of corporate actions
function actions(T) {
  const url = `https://www.nseindia.com/companies-listing/corporate-filings-actions?symbol=${encodeURIComponent(T)}`, out = new Map();
  for (const a of JSON.parse(read(`timeline/${T}/actions.json`))) {
    const s = a.subject, date = new Date(`${a.exDate} UTC`).toISOString().slice(0, 10), parts = [];
    const split = /split/i.test(s) && /R[se]\.? ?(\d+)[^\d]+?(?:to)[^\d]*(\d+)/i.exec(s), bonus = !/deb|ncrps|ncd/i.test(s) && /bonus[^\d]{0,4}(\d+) ?: ?(\d+)/i.exec(s);
    if (split && split[1] % split[2] === 0) parts.push(`Split each share into ${say(split[1] / split[2])}`);
    else if (split && split[1] > split[2]) parts.push(`Split every ${say(+split[2])} shares into ${say(+split[1])}`);
    if (bonus) parts.push(`${parts.length ? "gave" : "Gave"} ${say(+bonus[1])} free share${bonus[1] > 1 ? "s" : ""} for every ${+bonus[2] === 1 ? "one" : say(+bonus[2])} held`);
    if (parts.length) out.set(date, { date, what: parts.join(" and "), from: [[url, "Exchange record"]] });
  }
  return [...out.values()];
}
if (mode === "actions") for (const T of list) { // the rule part alone, and anything it passed over
  const a = actions(T), got = new Set(a.map((x) => x.date)); console.log(T, a.map((x) => `${x.date} ${x.what}`).join(" | "));
  JSON.parse(read(`timeline/${T}/actions.json`)).filter((x) => /bonus|split/i.test(x.subject) && !got.has(new Date(`${x.exDate} UTC`).toISOString().slice(0, 10))).forEach((x) => console.log("  PASSED OVER", x.exDate, x.subject));
}
else for (const T of list) {
  const raw = read(`timeline/${T}/events.json`), d = JSON.parse(raw), print = createHash("sha1").update(raw).digest("hex").slice(0, 12), news = JSON.parse(read(`people/${T}/news.json`)), bad = [];
  const byUrl = new Map(); news.forEach((x, i) => byUrl.has(x.attchmntFile) ? byUrl.get(x.attchmntFile).push(i) : byUrl.set(x.attchmntFile, [i]));
  // an old notice with no document has "-" as its link: it is then the notice that holds these very words
  const holds = (n, q) => flat(news[n].attchmntText || "").includes(q) || (existsSync(new URL(`timeline/${T}/docs/${n}.txt`, ROOT)) && flat(read(`timeline/${T}/docs/${n}.txt`)).includes(q));
  const of = (x) => (byUrl.get(x.src) || []).filter((n) => /^https/.test(x.src) || holds(n, flat(x.quote || "")));
  const proven = new Map(); (function walk(x, day = "") { if (!x || typeof x !== "object") return; day = x.statusDate || x.date || day; if (x.src && x.quote) proven.set(x.src + flat(x.quote), `${x.quote} ${day}`); Object.values(x).forEach((y) => walk(y, day)); })(JSON.parse(read(`people/${T}/people.json`)));
  const proof = (x, at) => {
    if (proven.has(x.src + flat(x.quote || ""))) return;
    const ns = byUrl.get(x.src); if (!ns) return bad.push(`${at}: not a link from the filing list: ${x.src}`);
    const q = flat(x.quote || ""); if (q.length < 20) return bad.push(`${at}: quote too short`);
    if (!ns.some((n) => holds(n, q))) bad.push(`${at}: quote not in the filing (open ${ns[0]}): "${x.quote.slice(0, 80)}"`);
    else if (!/^https/.test(x.src) && of(x).length > 3) bad.push(`${at}: too many notices hold these words, quote more of it`);
  };
  for (const e of d.events) {
    const at = `${e.date} ${e.what}`, all = [e, ...(e.also || [])];
    if (!/^\d{4}(-\d\d){0,2}$/.test(e.date) || new Date(e.date) > new Date()) bad.push(`${at}: date`);
    if (e.what.split(/\s+/).length > 14) bad.push(`${at}: over 14 words`);
    if (/[\u2013\u2014]/.test(e.what + (e.more || ""))) bad.push(`${at}: long dash`);
    all.forEach((x) => proof(x, at));
    // every figure shown must be printed in one of the filings it rests on
    const text = all.map((x) => proven.get(x.src + flat(x.quote || "")) || "").join(" ") + " " + all.flatMap(of).map((n) => (news[n].attchmntText || "") + (existsSync(new URL(`timeline/${T}/docs/${n}.txt`, ROOT)) ? read(`timeline/${T}/docs/${n}.txt`) : "")).join(" ").replace(/,/g, "");
    // or, for a sum written out in full, be that sum rounded (₹2,92,10,250 is ₹2.92 crore)
    const full = [...text.matchAll(/\d{6,}/g)].map((m) => +m[0]), SIZE = { lakh: 1e5, crore: 1e7, million: 1e6, billion: 1e9 };
    for (const m of `${e.what} ${e.more || ""}`.matchAll(/(\d[\d,]*(?:\.\d+)?)(?: (lakh|crore|million|billion))?/g)) {
      const num = m[1].replace(/,$/, "").replace(/,/g, ""), places = (num.split(".")[1] || "").length;
      if (!text.includes(num) && num !== e.date.slice(0, 4) && !(m[2] === "crore" && inMillions(text, num)) && !(m[2] && full.some((n) => (n / SIZE[m[2]]).toFixed(places) === num))) bad.push(`${at}: ${m[0]} is not in the filings cited`);
    }
  }
  if (mode === "check") { console.log(`${T} ${print}: ${d.events.length} events; ${bad.length} bad`); bad.forEach((b) => console.log("  " + b)); continue; }
  const v = existsSync(new URL(`timeline/${T}/verdict.json`, ROOT)) ? JSON.parse(read(`timeline/${T}/verdict.json`)) : {};
  if (mode !== "preview" && (v.print !== print || v.ok !== true || bad.length)) { console.log(`${T} NOT built: ${bad.length ? "facts without proof" : "not approved as it stands"}`); continue; }
  // every document an event rests on, each once, by the month it was filed
  const page = `https://www.nseindia.com/companies-listing/corporate-filings-announcements?symbol=${encodeURIComponent(T)}`, when = (n) => news[n].an_dt.slice(3, 11).replace("-", " ").trim();
  const from = (e) => { const got = new Map(); for (const x of [e, ...(e.also || [])]) { const n = of(x)[0]; if (/^https/.test(x.src)) got.set(x.src, [x.src, n === undefined ? "Exchange circular" : `Filing, ${when(n)}`]); else if (x.src === "-" && n !== undefined) got.set(`-${when(n)}`, [page, `Notice, ${when(n)}`]); } return [...got.values()]; };
  const nice = (t) => t.replace(/'/g, "\u2019");
  const out = [...d.events.map((e) => ({ date: e.date, what: nice(e.what.replace(/\.$/, "")), more: e.more ? nice(e.more) : undefined, from: from(e) })), ...actions(T)].sort((a, b) => b.date.localeCompare(a.date));
  writeFileSync(new URL(`timeline/${T}/public.json`, ROOT), JSON.stringify(out)); console.log(`${T} built: ${out.length}`);
}
