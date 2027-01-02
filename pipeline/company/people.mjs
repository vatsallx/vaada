// (preview T: local look only; delete public.json afterwards)
// The people behind a company, from data/next/people/T/people.json (people.md) to the page.
//   node pipeline/company/people.mjs check T…   every quote must be where the reader says it is; lists what a person must look at
//   node pipeline/company/people.mjs build T…   writes public.json, only if verdict.json approves exactly this people.json
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
// what a source is, in words, where its web address would mean nothing to a reader
const SITES = [[/cbi\.gov\.in/, "CBI"], [/greentribunal\.gov\.in/, "Green tribunal order"], [/enforcementdirectorate\.gov\.in/, "Enforcement Directorate"], [/federalregister\.gov/, "US government notice"], [/delhihighcourt\.nic\.in|dicellolevitt\.com/, "Court order"], [/indian-supreme-court-judgments/, "Supreme Court of India"], [/cestat\.gov\.in/, "Tax tribunal order"], [/lokpalonline\.gov\.in/, "Lokpal order"], [/legaleraonline\.com\/pdf_upload\/sebi-order/, "SEBI order"], [/jubilantpharmova\.com.*SAT-order/, "Tribunal order"], [/multibagg\.blob/, "Exchange filing"], [/glenmark\.b-cdn\.net.*concall/, "Results call"],
  [/newsonair\.gov\.in/, "All India Radio"], [/economictimes\.com/, "Economic Times"], [/financialexpress\.com/, "Financial Express"], [/asianage\.com/, "Asian Age"], [/thehansindia\.com/, "The Hans India"], [/etvbharat\.com/, "ETV Bharat"], [/bwlegalworld\.com/, "BW Legal World"], [/livelawbiz\.com/, "Live Law"], [/prnewswire\.com/, "Press release"],
  [/indiankanoon\.org\/doc|legalmeet\.in\/judgment|courtkutchehry\.com\/judg|barandbench.*\.pdf|USCOURTS/i, "Court order"], [/itat\.gov\.in/, "Tax tribunal order"], [/cci\.gov\.in.*order/i, "Competition Commission order"],
  [/RHP|dhrp/, "Prospectus"], [/placement-document/i, "Share sale document"], [/annual[-_%20 ]*report/i, "Annual report"],
  [/thehindubusinessline\.com/, "BusinessLine"], [/thehindu\.com/, "The Hindu"], [/timesofindia/, "The Times of India"], [/deccanherald/, "Deccan Herald"], [/thesamaja\.com/, "PTI, in The Samaja"], [/asianetnews\.com/, "Asianet Newsable"]];
const [mode, ...list] = process.argv.slice(2), ROOT = new URL("../../data/", import.meta.url);
const text = (p) => readFileSync(new URL(p, ROOT), "utf8"), flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
function files(dir) { return readdirSync(dir).flatMap((f) => { const p = `${dir}/${f}`; return statSync(p).isDirectory() ? files(p) : [p]; }); }
for (const T of list) {
  const D = `next/people/${T}/`, raw = text(`${D}people.json`), d = JSON.parse(raw), print = createHash("sha1").update(raw).digest("hex").slice(0, 12);
  // the main document: this year's annual report, last year's where companies close their books in December, or the listing document of a new company
  const DOC = ["AR26", "AR25", "PROSPECTUS"].find((a) => existsSync(new URL(`raw/${T}/${a}.txt`, ROOT))), isDoc = (s) => s.startsWith(`${DOC}:`);
  const ar = text(`raw/${T}/${DOC}.txt`).split("\n"), all = files(new URL(D, ROOT).pathname.replace(/\/$/, "").replace(/%20/g, " ")), base = (f) => f.split("/").pop(), stem = (f) => base(f).replace(/\.[^.]*$/, "");
  // text made from a document counts only if the document is there too; words a reader typed in are not proof
  const kept = new Set(all.filter((f) => /\.(pdf|html?|json|xml|png|jpe?g)$/i.test(f)).map(stem)), held = [], typed = [];
  for (const f of all) { if (!/\.(txt|html?|md)$/.test(f) || /\/ar\.txt$/.test(f)) continue; const raw = readFileSync(f, "utf8"); (/\.html?$/.test(f) || raw.includes("\f") || base(f) === "filings.txt" || kept.has(stem(f)) ? held : typed).push(flat(raw)); }
  const bad = [], look = []; let n = 0;
  const walk = (x, at) => {
    if (Array.isArray(x)) return x.forEach((y, i) => walk(y, `${at}[${y?.name || i}]`));
    if (!x || typeof x !== "object") return;
    if ("quote" in x || "src" in x) {
      n++; const q = flat(x.quote || ""), m = isDoc(x.src || "") && /:(\d+)/.exec(x.src);
      if (q.length < 8 || !x.src) bad.push(`${at}: no quote or source`);
      else if (m) { if (!flat(ar.slice(Math.max(0, m[1] - 41), +m[1] + 60).join(" ")).includes(q)) look.push(`${at}: not word for word near ${x.src}: "${x.quote.slice(0, 90)}"`); }
      else if (!/^https:\/\//.test(x.src)) bad.push(`${at}: source is not a link`);
      else if (!held.some((h) => h.includes(q))) look.push(typed.some((h) => h.includes(q)) ? `${at}: only in text with no original beside it, run orphans.py ${T}: ${x.src}` : `${at}: not in a saved file: ${x.src}`);
    }
    for (const [k, y] of Object.entries(x)) walk(y, `${at}.${k}`);
  };
  walk(d.people, "people"); walk(d.changes, "changes"); walk(d.cases, "cases"); walk(d.auditor, "auditor");
  if (mode === "check") { console.log(`${T} ${print}: ${d.people.length} people, ${d.changes.length} changes, ${d.cases.length} cases, ${n} facts; ${bad.length} bad, ${look.length} to look at`); [...bad, ...look].forEach((b) => console.log("  " + b)); continue; }
  const v = existsSync(new URL(`${D}verdict.json`, ROOT)) ? JSON.parse(text(`${D}verdict.json`)) : {};
  if (mode !== "preview" && (v.print !== print || v.ok !== true || bad.length)) { console.log(`${T} NOT built: ${bad.length ? "facts without proof" : "not approved as it stands"}`); continue; }
  const listing = { JPL: "https://www.morganstanley.com/content/dam/msdotcom/en/indiaofferdocuments/pdfs/Jio_Platforms_Limited_Red_Herring_Prospectus.pdf", VAML: "https://www.vedantalimited.com/uploads/shareholder-information/scheme-arrangement/Information-Memorandum-of-Vedanta-Aluminium.pdf" }[T];
  const report = DOC === "PROSPECTUS" ? listing : JSON.parse(text(`${D}reports.json`)).data.find((r) => r.toYr === `20${DOC.slice(2)}`)?.fileName ?? JSON.parse(text(`raw/${T}/docs.json`)).find((r) => r.id === DOC)?.url;
  if (!report) { console.log(`${T} NOT built: no web address for ${DOC}`); continue; }
  const link = (s) => (isDoc(s) ? report : s), name = (s) => (isDoc(s) ? (DOC !== "PROSPECTUS" ? `Annual report 20${DOC.slice(2)}` : T === "VAML" ? "Listing document" : "Prospectus") : /sci\.gov\.in/.test(s) ? "Supreme Court of India" : /1764314864285/.test(s) ? "Prospectus" : /(livelaw|livelawbiz|lawbeat)\.in|livelawbiz\.com/.test(s) && /\.pdf/i.test(s) ? "Court order" : /myneta\.info/.test(s) ? "Election affidavit" : /sebi\.gov\.in/.test(s) ? "SEBI order" : /prospectus/i.test(s) ? "Prospectus" : /nse(archives|india)|bseindia|bsmedia\.business-standard/.test(s) ? "Exchange filing" : SITES.find(([r]) => r.test(s))?.[1] ?? new URL(s).hostname.replace(/^(www|assets|cms-assets|files|cdn|ir)\./, ""));
  const cite = (x) => x && Object.fromEntries(Object.entries(x).filter(([k]) => k !== "src").map(([k, y]) => [k, Array.isArray(y) ? y.map((z) => (z && typeof z === "object" ? cite(z) : z)) : y && typeof y === "object" ? cite(y) : y]).concat(x.src ? [["url", link(x.src)], ["label", name(x.src)]] : []));
  // stage, amount and seriousness of each case: in the file itself, or in marks.json for the first five, read before the fields existed
  const marks = existsSync(new URL(`${D}marks.json`, ROOT)) ? JSON.parse(text(`${D}marks.json`)) : {};
  const cases = d.cases.map((c) => ({ ...cite(c), what: c.what.replace(/\.$/, ""), ...(c.stage ? {} : marks[c.what]) }));
  if (cases.some((c) => !c.stage)) { console.log(`${T} NOT built: a case without a stage`); continue; }
  const changes = d.changes.map(cite), auditor = cite(d.auditor), view = JSON.parse(text(`next/view/${T}.json`));
  const year = view.quarters.slice(-4).reduce((s, q) => s + (q.profit || 0), 0), sales = view.quarters.slice(-4).reduce((s, q) => s + (q.sales || 0), 0), oneOff = view.quarters.slice(-4).some((q) => q.profit < 0) && view.quarters.slice(-4).some((q) => q.profit > q.sales), fy = view.quarters.filter((q) => +q.period.slice(4) === Math.max(...view.quarters.filter((z) => z.period.startsWith("Q4")).map((z) => +z.period.slice(4)))), last = fy.length === 4 && !fy.some((q) => q.profit > q.sales) ? fy.reduce((s, q) => s + (q.profit || 0), 0) : 0, // one bad quarter must not turn every old dispute into a warning sign
    size = Math.max(year > 0 && !oneOff ? year : 0, last) || sales * 0.05, now = Date.now(), months = (iso) => (now - new Date(iso)) / 2.63e9;
  // warning signs, by rule and never by opinion
  // a case is large when it passes 5% of a year's profit; after a loss, a year's profit is taken as 5% of sales, as it is when one freak quarter turns a loss into a profit
  const TOP = /^(part-time |non-executive |executive |interim )*chair|chief executive|\bCEO\b|managing director|chief financial/i, signs = [];
  const minor = /deputy|joint|vice/i, gone = changes.filter((c) => c.what === "left" && TOP.test(c.role) && !minor.test(c.role) && !/interim/i.test(c.role) && months(c.date) < 12);
  if (auditor?.opinion === "qualified") signs.push({ say: (/yearly accounts got a clean opinion/i.test(auditor.note || "") ? "Auditors qualified their review of the half-year results" : "Auditor qualified the accounts"), to: "auditor" });
  if (auditor?.opinion === "emphasis") signs.push({ say: "Auditor drew attention to a point in the accounts", to: "auditor" });
  for (const c of changes) if (c.what === "left" && /^resign/i.test(c.why || "") && !/nomination/i.test(c.why) && months(c.date) < 24 && (TOP.test(c.role) && !minor.test(c.role) || /auditor/i.test(c.role))) signs.push({ say: `${c.name} resigned as ${c.role.replace(/ and .*/, "").replace(/^part-time /i, "").toLowerCase().replace("ceo", "CEO")}`, when: c.date, to: `change:${changes.indexOf(c)}` });
  const jobs = new Set(gone.map((c) => (/chair/i.test(c.role) ? "chair" : /financial/i.test(c.role) ? "money" : "chief"))).size;
  if (jobs > 1) signs.push({ say: jobs > 2 ? "All three top jobs changed hands within a year" : "Two of the three top jobs changed hands within a year", to: `change:${changes.indexOf(gone[0])}` });
  cases.forEach((c, i) => { c.red = (c.serious && c.stage === "open") || (c.crore >= size * 0.05 && c.crore >= 10 && (c.stage === "open" || (c.stage === "paid" && months(c.statusDate) < 24))) || undefined; if (c.red) signs.push({ say: c.what.replace(/\.$/, ""), now: c.serious || /\bstay|withdraw|(demand|order|notice|penalty) set aside|quash/i.test(c.status) ? c.status.replace(/\.$/, "") : undefined, crore: c.crore || undefined, show: c.show, when: c.statusDate, to: `case:${i}` }); });
  const order = cases.map((c, i) => [c, i]).sort(([a], [b]) => (b.red ? 1 : 0) - (a.red ? 1 : 0) || (b.stage === "open") - (a.stage === "open") || String(b.statusDate).localeCompare(String(a.statusDate)));
  signs.forEach((s) => { if (s.to.startsWith("case:")) s.to = `case:${order.findIndex(([, i]) => i === +s.to.slice(5))}`; });
  // shares: what founders have pledged, and what insiders bought and sold in the market in a year
  const load = (f) => { try { return JSON.parse(text(`${D}${f}`)).data || []; } catch { return null; } }, pl = (load("pledge.json") || [])[0], owned = pl && +pl.percPromoterHolding > 0;
  const deals = load("trades12.json")?.filter((x) => /promoter|director|key manag/i.test(x.personCategory) && /^Market (Purchase|Sale)$/.test(x.acqMode)), sum = (m) => deals && +(deals.filter((x) => x.acqMode === m).reduce((s, x) => s + +x.secVal, 0) / 1e7).toFixed(2);
  const shares = { pledged: owned ? +pl.percPromoterShares : undefined, at: pl?.shp, bought: sum("Market Purchase"), sold: sum("Market Sale") };
  if (shares.pledged >= 10) signs.push({ say: `Main owners have pledged ${shares.pledged}% of their shares`, when: shares.at ? new Date(`${shares.at} UTC`).toISOString().slice(0, 10) : undefined, to: "shares" });
  writeFileSync(new URL(`${D}public.json`, ROOT), JSON.stringify({ signs, people: d.people.map(cite), changes, cases: order.map(([c]) => c), auditor, shares }));
  console.log(`   yearly profit ${Math.round(year)}; signs: ${signs.map((s) => s.say + (s.crore ? ` [${s.crore}]` : "")).join(" | ") || "none"}; ${JSON.stringify(shares)}`);
  console.log(`${T} built`);
}
