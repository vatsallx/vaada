// node pipeline/company/build.mjs TICKER : everything we hold on a company, as one clean file for the page (view/TICKER.json). No model.
import { createHash } from "node:crypto"; import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { SECTORS, COMMON, MIX, sectorOf } from "./sectors.mjs"; import { MAPS, MIXES } from "./maps.mjs"; import { rivals } from "./rivals.mjs"; import { tables } from "./tables.mjs"; import { charts, stands } from "./charts.mjs";
const at = (p) => new URL(p, new URL("../../data/next/", import.meta.url)), load = (p) => (existsSync(at(p)) ? JSON.parse(readFileSync(at(p), "utf8")) : null);
const t = process.argv[2], snap = load(`snap/${t}.json`), nse = load(`nse/${t}.json`), brsr = load(`nse/${t}.brsr.json`), sheet = load(`work/${t}.sheet.json`) || { measures: {}, mix: {} }, hand = load(`hand/${t}.json`) || {};
const docs = [...load(`../raw/${t}/docs.json`), ...load(`../raw/${t}/manifest.json`).calls.map((c) => ({ id: c.id, label: `${c.quarter} call`, url: c.url }))];
const num = (v) => { const x = parseFloat(String(v ?? "").replace(/[,%]/g, "")); return Number.isFinite(x) ? x : null; }, r1 = (x, n = 1) => (x === null || !Number.isFinite(x) ? null : +x.toFixed(n));
const order = (p) => { const m = /^(?:Q([1-4]))?FY(\d\d)$/.exec(p); return +m[2] * 4 + (m[1] ? +m[1] - 4 : 0.5); };
// companies that split off a large business: sales start with the first quarter without it, and ratios that still mix the two are left out
const APART = { VEDL: { from: "Q3FY26", out: ["pe", "growth", "roe", "yield", "ret", "facts"] }, TMPV: { from: "Q3FY26", out: ["pe", "growth", "roe", "ret"] }, SIEMENS: { from: "Q3FY25", out: ["growth"] } }, apart = (x, k) => APART[x]?.out.includes(k);
{ // quarters the exchange's file left empty (insurers file in their own format) come from the results table; a history with many holes comes from it whole, so one line has one source
  const q = load(`../raw/${t}/financials.json`)?.tables.quarters, END = { Jun: 1, Sep: 2, Dec: 3, Mar: 4 }, row = (r) => q?.rows.find((x) => r.test(x.name))?.values.map(num) || [], S = row(/^(Sales|Revenue)/), N = row(/^Net Profit/);
  const there = new Map((q?.periods || []).map((p, i) => [`Q${END[p.slice(0, 3)]}FY${String((+p.slice(4) + (p.startsWith("Mar") ? 0 : 1)) % 100).padStart(2, "0")}`, { sales: S[i], profit: N[i] }]).filter(([p, x]) => /^Q\dFY\d\d$/.test(p) && Number.isFinite(x.sales) && Number.isFinite(x.profit)));
  const empty = (x) => !Number.isFinite(x.sales) || !Number.isFinite(x.profit), full = nse.quarters.filter((x) => !empty(x)), shared = full.filter((x) => there.has(x.period));
  const agree = shared.every((x) => Math.abs(there.get(x.period).sales / x.sales - 1) < 0.06 && Math.abs(there.get(x.period).profit - x.profit) <= Math.max(2, Math.abs(x.profit) * 0.06));
  if (nse.quarters.some(empty) && there.size >= 4 && agree) nse.quarters = full.length < nse.quarters.length * 0.75 ? [...there].slice(-12).map(([period, x]) => ({ segments: [], url: "", ...nse.quarters.find((y) => y.period === period), period, ...x })) : nse.quarters.map((x) => (empty(x) && there.has(x.period) ? { ...x, ...there.get(x.period) } : x));
  // a company that listed recently has only a few quarters with the exchange: earlier ones come from the results table, if the two agree where they overlap
  if (there.size > nse.quarters.length && nse.quarters.length < 8 && agree) for (const [period, x] of there) if (!nse.quarters.some((y) => y.period === period)) nse.quarters.push({ segments: [], url: "", period, ...x });
  nse.quarters.sort((x, y) => order(x.period) - order(y.period));
  if (APART[t]) nse.quarters = nse.quarters.filter((x) => order(x.period) >= order(APART[t].from));
  const end = Math.max(...nse.quarters.map((x) => order(x.period))); nse.quarters = nse.quarters.filter((x) => end - order(x.period) < 12); // three years, no older strays
}
const src = (x) => { const d = docs.find((y) => y.id === x.doc); return { label: d.label + (x.page ? `, page ${x.page}` : ""), url: d.url + (x.page ? `#page=${x.page}` : "") }; };

// measures
const sec = sectorOf(snap.industry), S = SECTORS[sec], rows = docs.filter((d) => ["Presentation", "Filing"].includes(d.kind)).flatMap((d) => tables(readFileSync(at(`../raw/${t}/${d.id}.txt`), "utf8"), d.id).map((r) => ({ ...r, age: order(/Q\dFY\d\d/.exec(d.id)[0]) }))).sort((a, b) => b.age - a.age);
const drawn = Object.values(MAPS[t] || {}).some((r) => r.chart) ? charts(t, docs.filter((d) => d.kind === "Presentation" && d.pages <= 130)).map((r) => ({ ...r, age: order(/Q\dFY\d\d/.exec(r.doc)[0]) })).sort((a, b) => b.age - a.age) : [];
const lender = ["lender", "bank"].includes(sec);
// the last twelve quarters (or years), minus old stray points: at least half the quarters across the chart must be there
const recent = (ps) => { const a = ps.sort((x, y) => order(x.period) - order(y.period)); if (!a.length) return a; const step = a[0].period.length === 4 ? 4 : 1, end = order(a.at(-1).period); let b = a.filter((p) => end - order(p.period) < 12 * step); while (b.length > 2 && b.length / ((end - order(b[0].period)) / step + 1) < 0.5) b = b.slice(1); return b; };
const LINES = new Map((load(`work/${t}.series.json`) || []).map((x) => [x.id, x]));
// money and counts are shown in one unit everywhere; the conversion is arithmetic, never a reading
const SCALE = { "₹ million": ["₹ crore", 0.1], "₹ billion": ["₹ crore", 100], "₹ lakh": ["₹ crore", 0.01], "₹ trillion": ["₹ lakh crore", 1], "US$ million": ["US$ m", 1], "US$ billion": ["US$ bn", 1], lakh: ["million", 0.1], crore: ["million", 10], "million litres": ["million litres", 1] };
const PER_UNIT = new Set(["ads", "arpob", "price", "profit_tonne", "rate", "revpar", "aov", "arpu", "bill", "sales_per_sqft", "yield"]); // rupees for one of something stay in rupees
const scaled = (v, k) => (k === 1 ? v : +(v * k).toPrecision(6));
const asks = [...S.measures, ...COMMON].filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i), measures = [];
let byCode = 0, byModel = 0, clash = [];
for (const m of asks) {
  if (hand.drop?.includes(m.id)) continue;
  const rule = MAPS[t]?.[m.id], got = new Map(), model = sheet.measures[m.id], picks = (model?.series || []).map((x) => LINES.get(x)).filter(Boolean), yearly = Boolean(rule?.yearly || (picks[0]?.yearly) || (!picks.length && model?.seen?.length && model.seen.every((s) => Object.keys(s.points).every((k) => k.length === 4)))), fixed = hand.measures?.[m.id];
  if (rule?.row) for (const r of rows) if ((!r.loose || rule.loose) && rule.row.test(r.label) && (!rule.block || rule.block.test(r.block)) && (!rule.doc || rule.doc.test(r.doc))) for (const p of r.points) if ((p.period.length === 4) === Boolean(rule.yearly) && !got.has(p.period)) { got.set(p.period, { period: p.period, value: p.value, quote: r.quote, ...src(r) }); }
  if (rule?.chart) for (const r of drawn) if (rule.chart.test(r.label) && (!rule.doc || rule.doc.test(r.doc))) for (const p of r.points) {
    const v = p.value * (rule.times || 1); if (p.period.length === 4 || v < (rule.min ?? -1e9) || v > (rule.max ?? 1e12)) continue;
    if (got.has(p.period)) { const g = got.get(p.period).value; if (Math.abs(g - v) > Math.abs(g) * 0.012) clash.push(`${m.id} ${p.period}: ${g} or ${v} on ${r.doc} p${r.page}`); } else got.set(p.period, { period: p.period, value: v, ...src(r) });
  }
  byCode += got.size;
  for (const x of picks) for (const p of x.points) if (!got.has(p.period)) { got.set(p.period, { period: p.period, value: p.value, quote: p.quote, ...src(p) }); byCode++; }
  const pics = (m) => (m?.seen || []).flatMap((s) => Object.entries(s.points).map(([period, value]) => ({ period, value, doc: s.doc, page: s.page, quote: "" })));
  for (const p of pics(model)) if (!got.has(p.period) && (p.period.length === 4) === yearly) { got.set(p.period, { period: p.period, value: p.value, quote: "", ...src(p) }); byModel++; }
  if (fixed) for (const p of fixed.points) got.set(p.period, { period: p.period, value: p.value, ...src(p) });
  else if (model && !rule?.yearly) for (const p of model.points || []) {
    if ((p.period.length === 4) !== (yearly || (!picks.length && model.points.every((q) => q.period.length === 4)))) continue; // quarters and years never share a line
    if (got.has(p.period)) { const g = got.get(p.period).value; if (Math.abs(g - p.value) > Math.abs(g) * 0.012) clash.push(`${m.id} ${p.period}: table ${g}, reader ${p.value}`); continue; }
    if (rule && !rule.fill) continue; // the company's own table is the one basis
    got.set(p.period, { period: p.period, value: p.value, quote: p.quote, ...src(p) }); byModel++;
  }
  const byYear = yearly || [...got.keys()].every((k) => k.length === 4);
  const points = rule?.yearly ? [...got.values()].sort((a, b) => order(a.period) - order(b.period)) : recent([...got.values()]);
  if (points.length < 3) continue; // two points are not a line
  let unit = model?.unit ?? m.unit; const sc = !rule && !fixed && !PER_UNIT.has(m.id) && SCALE[unit]; if (sc) { unit = sc[0]; points.forEach((p) => { p.value = scaled(p.value, sc[1]); }); }
  measures.push({ id: m.id, name: m.name, unit, draw: unit === "%" && m.unit !== "%" ? "line" : m.unit === "%" && unit !== "%" ? "bars" : m.draw, note: fixed?.note || rule?.note || (rule ? "" : model?.note) || "", yearly: byYear, points });
}
// measures only this company reports, straight from its own tables
for (const x of hand.drop?.includes("extra") ? [] : sheet.extra || []) {
  const got = new Map(); for (const p of [...(x.series || []).flatMap((id) => LINES.get(id)?.points || []), ...(x.seen || []).flatMap((s) => Object.entries(s.points).map(([period, value]) => ({ period, value, doc: s.doc, page: s.page, quote: "" }))), ...(x.points || [])]) if (!got.has(p.period)) got.set(p.period, { period: p.period, value: p.value, quote: p.quote, ...src(p) });
  const points = recent([...got.values()]); if (points.length < 3 || hand.drop?.includes(x.name) || measures.some((m) => m.name.toLowerCase() === x.name.toLowerCase())) continue;
  let unit = x.unit; const sc = SCALE[unit]; if (sc) { unit = sc[0]; points.forEach((p) => { p.value = scaled(p.value, sc[1]); }); }
  let id = `x-${x.name.toLowerCase().replace(/[^a-z]+/g, "-")}`; if (measures.some((m) => m.id === id)) id = `x-${x.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  byCode += points.length; measures.push({ id, name: x.name[0].toUpperCase() + x.name.slice(1), unit, draw: unit === "%" ? "line" : "bars", note: x.note || "", yearly: points[0].period.length === 4, points });
}
// fewer than five reported quarters in a row, or a line that stopped over a year ago, is not worth a chart
const last = order(nse.quarters.at(-1)?.period || "Q2FY27");
for (let i = measures.length - 1; i >= 0; i--) { const m = measures[i], e = order(m.points.at(-1).period); if (m.yearly ? last - e > 6.5 : last - e > 3) measures.splice(i, 1); }
// one tidy unit, and no stray decimals on large amounts
for (const m of measures) {
  if (/^(thousand )?tonnes$/.test(m.unit)) { const big = Math.max(...m.points.map((p) => p.value)) * (m.unit === "tonnes" ? 1 : 1000), [u, k] = big >= 1e6 ? ["million tonnes", 1e6] : big >= 1e3 ? ["thousand tonnes", 1e3] : ["tonnes", 1], f = (m.unit === "tonnes" ? 1 : 1000) / k; m.unit = u; if (f !== 1) m.points.forEach((p) => { p.value = +(p.value * f).toPrecision(4); }); }
  if (/^(₹|US\$)/.test(m.unit) && Math.min(...m.points.map((p) => Math.abs(p.value))) >= 1000) m.points.forEach((p) => { p.value = Math.round(p.value); });
}
// alarms: a person looks at each one before the page is published
const odd = [];
for (const m of measures) {
  const v = m.points.map((p) => p.value), mid = [...v].sort((a, b) => a - b)[v.length >> 1];
  if (m.unit === "%" && !/growth/i.test(m.name) && v.some((x) => x < 0 || x > 100) && !/solvency|combined|coverage|persist/i.test(m.name)) odd.push(`${m.name}: outside 0 to 100%`);
  if (m.unit !== "%") m.points.forEach((p, i) => { if (i && v[i - 1] > 0 && (p.value / v[i - 1] > 2.5 || p.value / v[i - 1] < 0.4)) odd.push(`${m.name} ${p.period}: ${v[i - 1]} to ${p.value}`); });
  else if (!/growth/i.test(m.name)) m.points.forEach((p, i) => { if (i && Math.abs(p.value - v[i - 1]) > Math.max(12, Math.abs(mid) * 0.5)) odd.push(`${m.name} ${p.period}: ${v[i - 1]}% to ${p.value}%`); });
  if (/₹ crore/.test(m.unit) && !lender && !/order|aum|debt|managed|collect|sold|inflow|value|launch|deposit|loan/i.test(m.name) && nse.quarters.at(-1)?.sales && v.at(-1) > nse.quarters.at(-1).sales * 1.3) odd.push(`${m.name}: larger than the company's sales`);
}
// splits
const mix = [], seg = nse.quarters.at(-1), FIX = { // raw names in the results filings
  "FMCG - Cigarettes": "Cigarettes", "FMCG - Others": "Other consumer goods", "Agri Business": "Farm produce", "Paperboards, Paper & Packaging": "Paper and packaging", "Power Generation and related activities": "Power generation", "Trading, investment and other activities": "Trading and investments", "Integrated Resources Management": "Coal and materials trading", "New Energy Ecosystem": "Solar and wind equipment", "Airport": "Airports", "Road": "Roads", "Commercial Mining": "Coal mining", "Mining Services": "Mining for others", "A. In India - (i) E&P - a) Offshore": "Oil and gas, offshore India", "A. In India - (i) E&P - b) Onshore": "Oil and gas, onshore India", "A. In India - (ii) Refining & Marketing": "Refining and fuel sales", "A. In India - (iii) Petrochemicals": "Petrochemicals", "B. Outside India-E&P": "Oil and gas, overseas", "C. Others Unallocated": "", "Zinc, Lead and others": "Zinc, lead and others", "Silver metal": "Silver", "Other Business Activities": "Others", "Renewable power generation and other related ancillary activities": "Renewable power", "Sale of Goods / Equipments and Related Services": "Equipment sales", "Transmission": "Transmission", "Smart Meter": "Smart meters", "Energy Solutions Platform": "Energy solutions", "Treasury operations": "Treasury", "Treasury Operation": "Treasury", "Treasury Operations": "Treasury", "Corporate/ Wholesale Banking operations": "Corporate banking", "Corporate/Wholesale Banking Operations": "Corporate banking", "Corporate / Wholesale Banking Operations": "Corporate banking", "Corporate / Wholesale Banking": "Corporate banking", "Corporate/Wholesale Banking": "Corporate banking", "Wholesale Banking Operations": "Corporate banking", "Retail Banking Operations": "Retail banking", "Retail Banking oprations- Other Retail Banking": "Retail banking", "Retail Banking oprations- Digital Banking": "Digital banking", "Retail Banking - Other Retail Banking": "Retail banking", "Retail Banking - Digital Banking": "Digital banking", "Other Retail Banking": "Retail banking", "Other Banking operations": "Others", "Other Banking Operations": "Others", "Insurance Business": "Insurance", "Unalloctaed": "", "Exceptional Items": "", "Capital & Reserves & Surplus": "", "Capital and Reserves": "", "Assets Classified as Held for Sale": "", "Other Unallocated Income": "", "Share of Joint Venture Profit/(Loss)": "", "Commercial Vehicle": "Commercial vehicles", "a) Healthcare services": "Hospitals", "b) Retail health and diagnostics": "Clinics and diagnostics", "c) Digital health and pharmacy distribution": "Pharmacies and digital health", "c) Retail health and diagnostics-Discontinued operations": "", "d) Others": "Others", "Hotel Services": "Hotels", "Air and Institutional Catering": "Catering", "Downstream Petroleum": "Refining and fuel sales", "Exploration & Production of Hydrocarbons": "Oil and gas production", "Discontinued Operations": "", "Production": "Manufacturing and resources", "Natural Gas Transmission/Marketing": "Natural gas", "LPG Transmission": "Cooking gas pipelines", "LPG and Liquid Hydrocarbons": "Cooking gas and liquids", "Other Segment": "Others", "City Gas": "City gas", "(a) Segment – Home appliances and air solution division": "Appliances and air conditioners", "(b) Segment – Home entertainment division": "Televisions and entertainment", "Lending (Excluding Housing Finance)": "Lending", "Health Insurance (Refer Note: 7)": "Health insurance", "Stock and Securities Broking": "Broking", "Beverage Alcohol": "Alcoholic drinks", "Sports": "Sports", "Automotive and related activity": "", "- Tata and other brands vehicles": "", "(a) Passenger Vehicle": "Tata cars and SUVs", "(b) Corporate/Unallocable": "", "- Jaguar and Land Rover": "Jaguar Land Rover", "Corporate/Unallocable": "", "Zinc - international": "Zinc, international", "Steel and related value added products": "Steel products", "MDO Operation and other related services": "Mining for others", "Copper and related product": "Copper", "1. Wealth Management": "Wealth management", "2. Capital Markets": "Capital markets", "3. Asset and Private Wealth Management": "Asset and private wealth management", "4. Home finance": "Home loans", "5. Treasury Investments": "Own investments", "6. Intersegment": "", "Product licenses and related activities": "Software products", "IT solutions and consulting services": "Services", "Port Operation": "Ports", "Logistic Operation": "Logistics", "Hospitals & Clinics": "Hospitals and clinics", "0": "", "Recruitment Solutions": "Recruitment (Naukri)", "99acres for real estate": "Property (99acres)", "-  Mobile Services": "Mobile", "-  Homes, Office and Other Services": "Homes and offices", "-  Inter-segment eliminations": "", "Crude Oil (Including Condensate)": "Crude oil", "Generation": "Power generation", "Liquid Terminal Division": "Liquid terminals", "Gas Terminal Division": "Gas terminals", "Others (Including plastic products)": "Others", "Conductor": "Conductors", "Transformer and speciality oils": "Transformer oils", "Power / Telecom cables": "Cables", "CRDMO": "Research and manufacturing for others", "Nutrient and other allied business": "Fertilisers", "Crop protection": "Crop protection", "Visvesaraya Iron & Steel Plant": "Visvesvaraya Steel Plant", "Telecom": "Telecom",
  "Fiancial Services": "Financial services", Retails: "Retail", "Hi Tech": "Hi-tech", "Energy Utilities Resources and services": "Energy and utilities", "All other segments": "Others", "All other segments (Residual)": "Others", "India food ordering and delivery": "Food delivery", "Hyperpure supplies (B2B business)": "Supplies to restaurants", "Corporate (unallocated)": "" };
const CAPS = /^(IT|FMCG|US|UK|EV|B2B|B2C|API|APIs|LPG|CNG|PVC|CPVC|EMS|AC|ACs|NBFC|PCB|UAE|R&D|LED|UPS|PET|ABS|BPO|BFSI|TV|DTH|MRO|IVD|AMC|CDMO|CRAMS)$/i;
const WHOLE = { exim: "Export and import cargo", dom: "Domestic cargo", "row": "Rest of the world", "americas": "Americas", "america": "Americas", "europe,middle east and africa": "Europe, Middle East and Africa", "europe, middle east and africa (emea)": "Europe, Middle East and Africa", "airtel business": "Airtel Business", "retail banking- other retail banking": "Retail banking", "retail banking - others": "Retail banking", "electro - mechanical projects and commercial air conditioning systems": "Projects and commercial cooling", "unitary products": "Room cooling products", "railway sub system and defense division": "Railway and defence", "residential": "Residential", "passive infrastructure services": "Telecom towers", "construction equipments": "Construction equipment", "agri machinery products": "Farm machinery", "homes services": "Home broadband" };
const bare = (n) => n.toLowerCase().replace(/^\s*\(?[a-z0-9]{1,2}[).:]/, "").replace(/[^a-z]/g, ""), PLAIN = Object.fromEntries([...Object.entries(WHOLE), ["emp and commercial air conditioning systems", "Projects and commercial cooling"], ["electronics manufacturing services", "Electronics"], ["electronics manufacturing services ems", "Electronics"]].map(([k, v]) => [bare(k), v]));
const neat = (n) => { if (/^apmea$/i.test(n.trim())) return "Asia Pacific, Middle East, Africa"; if (/^business[ -]to[ -]business\b/i.test(n.trim())) return "Business to business"; if (/^design led\b/i.test(n.trim())) return "Design-led manufacturing"; if (/^fmeg$/i.test(n.trim())) return "Fast moving electrical goods"; if (/^epc$/i.test(n.trim())) return "EPC projects"; n = n.replace(/\s*\([A-Z]{2,5}\)\s*$/, ""); if (/^bps$/i.test(n.trim())) return "Business process services"; if (/^it$/i.test(n.trim())) return "IT services"; const w = PLAIN[bare(n)]; if (w) return w; let x = (FIX[n] ?? n).replace(/&amp;/g, "&").replace(/Prodcuts/g, "Products").replace(/^(?:[A-Z]\s*\)\s*)?segment\s*[-:\u2013]?\s*[A-Z0-9]\s*\(\s*(.+?)\s*\)$/i, "$1").replace(/^segment\s*[-:\u2013]\s*/i, "").replace(/\s*\((?:including|incl\.?|refer|note|see)\b[^)]*\)/gi, "").replace(/[\s$#*@^~]+$/, "").replace(/^\s*(?:\(?[a-z0-9]{1,3}[).:]|[-–•])\s*/i, "").replace(/\s*(?:segment|business(?:es)?|division)\s*$/i, "").replace(/\s+/g, " ").trim(); if (/^(all )?others?\b|^other (?:segments?|business|operat|reconcil)|^residual/i.test(x)) return "Others"; if (x === x.toUpperCase()) x = x.toLowerCase(); x = x.split(" ").map((w, k) => (CAPS.test(w) ? w.toUpperCase().replace(/S$/, (q) => (/^(APIS|ACS)$/i.test(w) ? "s" : q)) : k && /^[A-Z][a-z]+$/.test(w) && /^(and|of|the|with|for|in|goods|products|services|finance|banking|care|power|equipment|systems|automation|industry|retail|chemicals?)$/i.test(w) ? w.toLowerCase() : w)).join(" "); return x ? x[0].toUpperCase() + x.slice(1) : x; };
const NOT = /^total|inter.?-?segment|eliminat|unallocat|unallocable|reconcil|^less\b|^add\b/i;
if (seg?.segments.length > 1) {
  const raw = seg.segments.filter((x) => x.name && !NOT.test(x.name.trim()) && (FIX[x.name] ?? x.name) !== ""), parts = []; for (const x of raw) { const name = neat(x.name), had = parts.find((z) => z.name === name); had ? (had.value += x.sales) : parts.push({ name, value: x.sales }); }
  const all = parts.reduce((a, x) => a + x.value, 0), big = parts.filter((x) => x.value / all >= 0.002);
  // the parts must be the whole: no negative part, and together close to reported sales (they run a little over it when divisions sell to each other)
  if (big.length > 1 && !parts.some((x) => x.value < 0) && all >= seg.sales * 0.93 && all <= seg.sales * 1.15) mix.push({ title: big.reduce((a, x) => a + (/^(others|outside india|within india)$|america|europe|india|asia|africa|world|middle east|\bu\.?[ska]\b|emea|apmea|\binternational\b|abroad|pacific|australia|japan|china|overseas|domestic|export/i.test(x.name) && !/cargo/i.test(x.name) ? x.value : 0), 0) >= all * 0.95 ? "Sales by region" : lender ? "Income by business" : "Sales by business", period: seg.period, parts: big.map((x) => ({ name: x.name, value: r1((x.value / all) * 100) })), label: `${seg.period.slice(0, 2)} ${seg.period.slice(2)} results filing`, url: "https://www.nseindia.com/companies-listing/corporate-filings-financial-results" });
}
for (const r of MIXES[t] || []) { const hit = rows.filter((x) => !x.loose && r.section.test(x.section) && r.rows.test(x.label)), top = hit.filter((x) => x.doc === hit[0]?.doc), parts = top.map((x) => ({ name: x.label, value: x.points[0].value })), s = parts.reduce((a, x) => a + x.value, 0); if (s > 98.5 && s < 101.5) mix.push({ title: MIX[r.id], period: top[0].points[0].period, parts, ...src(top[0]) }); }
for (const [id, m] of [...Object.entries(sheet.mix || {}).filter(([k]) => !hand.dropMix?.includes(k)), ...Object.entries(hand.mix || {})]) mix.push({ title: MIX[id], note: m.note, period: m.period, parts: m.parts.map((p) => ({ name: p.name, value: m.total ? +((p.value / m.parts.reduce((a, q) => a + q.value, 0)) * 100).toFixed(1) : p.value })), ...src(m) }); // amounts are turned into shares
const y = brsr?.years[0];
if (!mix.some((m) => /business|product/.test(m.title)) && /^consol/i.test(y?.basis || "") && y?.products.length > 1 && y.products.every((p) => p.name.length < 40) && Math.abs(y.products.reduce((a, p) => a + p.value, 0) - 100) <= 2) mix.push({ title: "Sales by product", period: y.fy, parts: y.products, label: `${y.fy} responsibility report`, url: y.url });
for (let i = mix.length - 1; i >= 0; i--) { const v = mix[i].parts.map((p) => p.value); if (Math.max(...v) / v.reduce((x, y) => x + y, 0) > 0.98) mix.splice(i, 1); } // one part is nearly everything: nothing to show
{ // the same split twice under two names says nothing new: the newer one, from the results filing, stays
  const words = (n) => n.toLowerCase().match(/[a-z]{4,}/g) || [], biz = mix.find((m) => m.title === "Sales by business");
  for (const title of ["Sales by product", "Sales by type of customer"]) { const i = mix.findIndex((m) => m.title === title);
  const vals = (m) => m.parts.map((p) => p.value).filter((x) => x >= 1).sort((x, y) => y - x);
  if (biz && i >= 0 && vals(mix[i]).length === vals(biz).length && vals(biz).every((v, k) => Math.abs(v - vals(mix[i])[k]) < 0.3)) { mix.splice(i, 1); continue; }
  if (biz && i >= 0 && mix[i].parts.length === biz.parts.length && mix[i].parts.every((p) => /^others?\b/i.test(p.name) || biz.parts.some((b) => words(b.name).some((w) => words(p.name).includes(w))))) mix.splice(i, 1); }
}
for (let i = mix.length - 1; i > 0; i--) if (mix.findIndex((m) => m.title === mix[i].title) < i) mix.splice(i, 1); // one split to a name, the filing's first
for (const m of mix) m.parts = m.parts.filter((p) => p.value >= 0.05 * (m.parts.reduce((a, x) => a + x.value, 0) / 100)); // a slice that would read 0%
mix.forEach((m) => m.parts.sort((a, b) => /^(others?|rest of the world)$/i.test(a.name) - /^(others?|rest of the world)$/i.test(b.name) || b.value - a.value));
// who it sells to
const facts = [], group = /^consol/i.test(y?.basis || ""); const fact = (name, v, old) => v && facts.push({ name, value: v, before: old || null, label: `${y.fy} responsibility report${group ? "" : ", parent company only"}`, url: y.url });
if (y && y.now.dealers >= 20) { fact("Dealers", y.now.dealers, y.before.dealers); fact("Ten largest dealers, share of dealer sales", y.now.topDealers && `${y.now.topDealers}%`, y.before.topDealers && `${y.before.topDealers}%`); fact("Sold through dealers", y.now.viaDealers && `${y.now.viaDealers}%`, y.before.viaDealers && `${y.before.viaDealers}%`); fact("Exports, share of sales", y.exports && `${y.exports}%`); if (y.countries > 1) fact("Countries served", y.countries); }

// ratios, all from the last close and the company's own statements
const T = (f, k, n, from = -1) => { const tb = f?.tables[k], r = tb?.rows.find((x) => n.test(x.name)); return r ? num(r.values.at(from)) : null; };
const close = nse.prices.at(-1);
const ratiosOf = (f, price) => {
  const eq = T(f, "balance-sheet", /^Equity Capital/), res = T(f, "balance-sheet", /^Reserves/), debt = T(f, "balance-sheet", /^Borrowing/), pl = f.tables["profit-loss"], ttm = pl.periods.at(-1) === "TTM", sales = pl.rows.find((r) => /^(Sales|Revenue)/.test(r.name)).values.map(num), full = ttm ? sales.slice(0, -1) : sales;
  const eps = T(f, "profit-loss", /^EPS/), g = full.length > 3 && full.at(-4) > 0 && !/\(S\)/.test(pl.periods.at(ttm ? -5 : -4)) ? (Math.pow(full.at(-1) / full.at(-4), 1 / 3) - 1) * 100 : null;
  const op = T(f, "profit-loss", /^(OPM|Financing Margin)/);
  // a quarter with a one-time gain makes profit, and so price to earnings, look wrong: leave it blank
  const other = (f.tables.quarters?.rows.find((r) => /^Other Income/.test(r.name))?.values || []).slice(-8).map(num).filter((x) => x !== null), usual = Math.max(0, [...other].sort((a, b) => a - b)[other.length >> 1] || 0), year = (T(f, "profit-loss", /^Profit before tax/) || 0), oneOff = other.slice(-4).some((x) => Math.abs(x - usual) > Math.abs(year) * 0.15);
  return { lender, sales: sales.at(-1), growth: r1(g), margin: lender ? null : op, roce: T(f, "ratios", /^ROCE/), roe: T(f, "ratios", /^ROE/) ?? r1((T(f, "profit-loss", /^Net Profit/, ttm ? -2 : -1) / (T(f, "balance-sheet", /^Equity Capital/, -2) + T(f, "balance-sheet", /^Reserves/, -2))) * 100), debt: lender || eq === null ? null : r1(debt / (eq + res), 2), pe: eps > 0 && !oneOff && price && price / eps < 1000 ? r1(price / eps) : null };
};
const fin = load(`../raw/${t}/financials.json`), me = ratiosOf(fin, close[1]), cap = Math.round((num(snap.cap) * close[1]) / num(snap.price));
const ratios = [["Market value", `₹${cap.toLocaleString("en-IN")}`, "crore"], ["Price to earnings", apart(t, "pe") ? null : me.pe], ["Price to book", r1(close[1] / num(snap.book))], ["Return on equity", apart(t, "roe") ? null : num(snap.roe), "%"], lender ? null : ["Return on capital", num(snap.roce), "%"], lender ? null : ["Operating margin", me.margin, "%"], lender ? null : ["Debt to equity", me.debt], ["Sales growth, 3 years", apart(t, "growth") ? null : me.growth, "%"], ["Dividend yield", apart(t, "yield") ? null : num(snap.yield), "%"]].filter((x) => x && x[1] !== null).map(([name, value, unit]) => ({ name, value, unit: unit || "" }));
// rivals
const close1 = (x) => +(readFileSync(at(`../prices/${close[0]}.csv`), "utf8").match(new RegExp(`^${x.replace(/[&-]/g, "\\$&")},[^,]*,(.*)$`, "m"))?.[1] || 0);
const names = new Map(load("../../web/data/tickers.json").map((c) => [c[0], c[1]]));
// rivals: chosen by hand, and when a list is long the five nearest in size
const same = rivals(t).length ? rivals(t) : [t];
const near = (a) => { if (a.length <= 6) return a; const i = a.findIndex((p) => p.ticker === t), from = Math.max(0, Math.min(i - 2, a.length - 6)); return a.slice(from, from + 6); };
const peers = near(same.map((x) => { const f = load(`../raw/${x}/financials.json`); return f && { ticker: x, name: names.get(x) || x, ...ratiosOf(f, close1(x)), ...Object.fromEntries(["pe", "growth", "roe"].filter((k) => apart(x, k)).map((k) => [k, null])) }; }).filter(Boolean).sort((a, b) => b.sales - a.sales));
const rr = fin.tables.ratios, rl = rr?.rows.find((r) => (lender ? /^ROE/ : /^ROCE/).test(r.name)), rp = rl ? rr.periods.map((p, i) => ({ period: `FY${p.slice(-2)}`, value: num(rl.values[i]), ok: /^Mar \d{4}$/.test(p) })).filter((p) => p.ok && p.value !== null).map(({ period, value }) => ({ period, value })) : [];
const ret = rp.length > 2 && !apart(t, "ret") ? { name: lender ? "Return on equity" : "Return on capital", unit: "%", points: rp } : null;
// owners
const sh = fin.tables.shareholding, OWN = { Promoters: "Founders and parent", FIIs: "Foreign funds", DIIs: "Indian funds", Government: "Government", Public: "Public", Others: "Others" };
const owners = sh && { title: "Owners", period: sh.periods.at(-1), parts: sh.rows.map((r) => ({ name: OWN[r.name.replace(/\s*\+$/, "")], value: num(r.values.at(-1)) })).filter((p) => p.name && p.value >= 0.1).sort((a, b) => (a.name === "Others") - (b.name === "Others") || b.value - a.value) };
// the checker's verdict counts only if it judged exactly these numbers; anything changed since means a new check
const print = createHash("sha1").update(JSON.stringify([sheet.about, measures.map((m) => [m.id, m.name, m.unit, m.note, m.points.map((p) => [p.period, p.value, p.url])]), mix.map((m) => [m.title, m.period, m.parts])])).digest("hex");
const verdict = process.argv[3] === "raw" ? null : load(`work/${t}.verdict.json`), judged = verdict && load(`work/${t}.audit.json`)?.print === print; let gone = [];
// quarters the checker found and the reader missed: taken only when code finds the number printed on that page too
const squash = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
function addTo(m, list) {
  for (const p of list) {
    if (m.points.some((x) => x.period === p.period) || (p.period.length === 4) !== Boolean(m.yearly)) continue;
    const as = m.unit === "₹ crore" ? [1, 100, 0.1, 0.01] : m.unit === "MW" ? [1, 1000] : m.unit === "million" ? [1, 0.1, 0.001] : [1]; // the page may print ₹ billion, ₹ million, ₹ lakh, GW for MW, thousands for million
    let ok = false; try { ok = p.quote ? squash(((x) => (p.page ? x.split("\f")[p.page - 1] : x))(readFileSync(at(`../raw/${t}/${p.doc}.txt`), "utf8")) || "").includes(squash(p.quote)) && squash(p.quote).length >= 12 && (p.quote.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number).some((n) => as.some((k) => Math.abs(n * k - Math.abs(p.value)) < 1e-6 * Math.abs(p.value))) : as.some((k) => stands(t, p.doc, p.page, { [p.period]: +(p.value / k).toFixed(4) }) === null); } catch {}
    if (ok) m.points.push({ period: p.period, value: p.value, quote: p.quote || "", ...src(p) }); else odd.push(`${m.name}: ${p.period}=${p.value} could not be proven, not added`);
  }
  m.points = recent(m.points);
}
if (judged) {
  const keep = new Set(verdict.keep || []), fix = verdict.fix || {};
  for (let i = measures.length - 1; i >= 0; i--) { const m = measures[i], f = fix[m.id]; if (!keep.has(m.id) && !f) { gone.push(m.name); measures.splice(i, 1); continue; } if (f) { if (f.note !== undefined) m.note = f.note; if (f.name) m.name = f.name; if (f.unit !== undefined) m.unit = f.unit; if (f.remove) m.points = recent(m.points.filter((p) => !f.remove.includes(p.period))); if (f.add) addTo(m, f.add); if (m.points.length < 3) { gone.push(m.name); measures.splice(i, 1); } } }
  for (let i = mix.length - 1; i >= 0; i--) { const k = `mix: ${mix[i].title}`; if (fix[k]) { if (fix[k].name) mix[i].title = fix[k].name; } else if (!/results filing$/.test(mix[i].label || "") && !keep.has(k)) { gone.push(mix[i].title); mix.splice(i, 1); } }
}
if (judged) for (let i = mix.length - 1; i >= 0; i--) if (verdict.hide?.[mix[i].title]) mix.splice(i, 1); // a split that repeats another one, hidden by the checker
// each large division's sales, quarter by quarter, as tagged in the results filings; a quarter counts only when its divisions add up to the company's sales
const divisions = [];
if (!lender && mix.some((m) => /results filing$/.test(m.label || ""))) {
  const key = (n) => neat(n).toLowerCase().replace(/\([^)]*\)/g, "").replace(/\b(products?|and|services?|segment|division|business|the)\b|[^a-z]/g, ""), same = (a, b) => a === b || (Math.min(a.length, b.length) >= 6 && (a.startsWith(b) || b.startsWith(a)));
  const qs = nse.quarters.map((q) => {
    const m = new Map(); for (const x of (q.segments || []).filter((x) => x.name && !NOT.test(x.name.trim()) && (FIX[x.name] ?? x.name) !== "")) { const k = key(x.name); m.set(k, (m.get(k) || 0) + x.sales); }
    const all = [...m.values()].reduce((a, x) => a + x, 0); return { period: q.period, url: q.url, all, m: m.size > 1 && all >= q.sales * 0.93 && all <= q.sales * 1.15 ? m : null };
  });
  const now = qs.at(-1);
  for (const name of new Set(seg.segments.filter((x) => x.name && !NOT.test(x.name.trim()) && (FIX[x.name] ?? x.name) !== "").map((x) => neat(x.name)))) {
    const k = key(name); if (!now.m || name === "Others" || (now.m.get(k) || 0) < now.all * 0.08) continue;
    const pts = []; for (let i = qs.length - 1; i >= 0; i--) { const hit = qs[i].m && [...qs[i].m].filter(([x]) => same(x, k)); if (!hit || hit.length !== 1 || !(hit[0][1] > 0)) break; pts.unshift({ period: qs[i].period, value: Math.round(hit[0][1]), label: `${qs[i].period.slice(0, 2)} ${qs[i].period.slice(2)} results filing`, url: qs[i].url }); } // unbroken to the newest quarter
    const leap = pts.find((p, i) => (i >= 4 && (p.value / pts[i - 4].value > 2.5 || p.value / pts[i - 4].value < 0.4)) || (i && (p.value / pts[i - 1].value > 4 || p.value / pts[i - 1].value < 0.25)));
    if (judged && verdict.hide?.[name]) continue; // a division whose older quarters were later restated, hidden by the checker
    if (leap) { odd.push(`division ${name} ${leap.period}: a leap, left out`); continue; }
    if (pts.length >= 6) divisions.push({ name, unit: "₹ crore", draw: "bars", points: pts });
  }
  if (divisions.length < 2) divisions.length = 0; divisions.sort((a, b) => b.points.at(-1).value - a.points.at(-1).value); divisions.splice(4);
  // the same numbers read from a presentation are not shown twice
  for (let i = measures.length - 1; i >= 0; i--) if (measures[i].unit === "₹ crore" && divisions.some((d) => { const both = measures[i].points.map((p) => [p.value, d.points.find((x) => x.period === p.period)?.value]).filter((x) => x[1]); return both.length >= 3 && both.filter(([a, b]) => Math.abs(a / b - 1) < 0.03).length >= both.length * 0.7; })) { gone.push(`${measures[i].name} (shown by division)`); measures.splice(i, 1); }
}
mkdirSync(at("view/"), { recursive: true });
for (const m of measures) if (m.unit === "thousand" && Math.max(...m.points.map((p) => p.value)) >= 1000) { m.unit = "million"; m.points.forEach((p) => { p.value = +(p.value / 1000).toPrecision(4); }); } // a display choice, made after the checking
// trade shorthand, as the companies' own documents spell it out
const SAY = [[/\bDET excl\. TAO\b/, "Engineering business, without TAO"], [/\bDET organic, YoY\b/, "Engineering business, without acquisitions"], [/\bDET\b/, "Engineering business"], [/^EEB$/, "Emerging entrepreneurs business"], [/\bCASA\b/, "Low-cost"], [/^GPWIS$/, "General purpose wagon scheme"], [/^TEUs$/, "Twenty-foot containers"], [/^EBITDA per tonne$/, ""], [/^reported EBITDA$/, "As reported"], [/^POS terminals$/, "Card machines at shops"],
  [/\bNCB\b/, "Nitrochlorobenzene"], [/\bDCB\b/, "Dichlorobenzene"], [/\bBPS\b/, "business process"], [/\bBFSI\b/, "Banking, finance and insurance"], [/^EMEA$/, "Europe, Middle East, Africa"], [/^NCR$/, "Delhi region"], [/^MMR$/, "Mumbai region"], [/^Utility, IPP and C&I$/, "Utilities, power producers, businesses"], [/^RE Asset Management services$/, "Operation and maintenance"], [/\bSME loans\b/, "Small business loans"], [/^MSME$/, "Small businesses"],
  [/^Port and SEZ Activities$/, "Ports and economic zones"], [/^KFC India$/, "KFC in India"], [/^Power Generation from ?-? ?(Solar|Wind)$/i, "$1 power"], [/^NTPC group$/, "Whole group"], [/^APL Apollo brand$|^SG Premium brand$|^UAE operations$|^Mundra$/, ""], [/\bAC\b/, "air conditioners"]];
const plainly = (x) => SAY.reduce((a, [r, w]) => a.replace(r, w), x);
for (const m of measures) { m.name = plainly(m.name); if (m.note) m.note = plainly(m.note); }
for (const m of mix) { if (m.note) m.note = plainly(m.note); for (const p of m.parts) p.name = plainly(p.name); }
for (const m of mix) if (m.parts.length > 8) { // a ring of many slivers says little: the seven largest stay, the rest are added up
  const isRest = (p) => /^(others?|other countries|rest of (the )?world)$/i.test(p.name), named = m.parts.filter((p) => !isRest(p)).sort((a, b) => b.value - a.value), rest = [...named.slice(7), ...m.parts.filter(isRest)];
  m.parts = [...named.slice(0, 7), { name: "Others", value: +rest.reduce((a, p) => a + p.value, 0).toFixed(1) }];
}
for (const m of [...measures, ...mix]) if (m.note) m.note = m.note.replace(/\b(Q[1-4])(FY\d\d)\b/g, "$1 $2");
if (process.argv[3] === "numbers") { // results day: the money, the price and the owners are new at once; the checked charts stay as they are until the documents have been read
  const was = load(`view/${t}.json`); if (!was) throw new Error("no page yet");
  writeFileSync(at(`view/${t}.json`), JSON.stringify({ ...was, close: { date: close[0], price: close[1] }, prices: nse.prices, ratios, quarters: nse.quarters.map((q) => ({ period: q.period, sales: q.sales, profit: q.profit })), ret, owners, peers }));
  console.log(`${t}: numbers to ${nse.quarters.at(-1).period}, price of ${close[0]}`); process.exit(0);
}
writeFileSync(at(`view/${t}.json`), JSON.stringify({ about: sheet.about, sector: S.name, industry: snap.industry, lender, close: { date: close[0], price: close[1] }, prices: nse.prices, ratios, quarters: nse.quarters.map((q) => ({ period: q.period, sales: q.sales, profit: q.profit })), ret, measures, mix, divisions, facts: apart(t, "facts") ? [] : facts, owners, peers }));
console.log(`${t}: ${measures.length} measures (${byCode} numbers by code, ${byModel} by the reader), ${mix.length} splits [${mix.map((m) => m.title + " " + Math.round(m.parts.reduce((a, p) => a + p.value, 0))).join(", ")}], ${divisions.length} divisions [${divisions.map((d) => `${d.name} ${d.points.length}`).join(", ")}], ${facts.length} facts, ${peers.length} rivals${clash.length ? "\n  DIFFER " + clash.join("; ") : ""}${odd.length ? "\n  ODD " + odd.join("; ") : ""}${judged ? `\n  CHECKED${gone.length ? ", dropped " + gone.join(", ") : ""}` : ""}`);
writeFileSync(at(`work/${t}.review.json`), JSON.stringify({ odd, clash, print, judged: Boolean(judged), gone }));
