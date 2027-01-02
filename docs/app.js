import { drawCard } from "./card.js";

// the folder the site is served from: "" at a root, "/vaada" on GitHub Pages
const BASE = new URL(".", import.meta.url).pathname.slice(0, -1);

const app = document.getElementById("app");
const shareBtn = document.getElementById("share");
const sheet = document.getElementById("sheet");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const PUBLIC = "public" in document.documentElement.dataset; // the hosted copy: no server behind it to read a new company
const V = document.documentElement.dataset.v ? `?v=${document.documentElement.dataset.v}` : ""; // every release has its own address for the data, so a saved list never meets a newer page
const LIVE = document.documentElement.dataset.live || ""; // address of the live lookup (worker/), once it is switched on
const WORD = { kept: "Kept", missed: "Missed", dropped: "Dropped", pending: "Pending" };
const ORDER = ["kept", "missed", "dropped", "pending"];

let tickers = [];        // every listed company: [symbol, name], and its BSE code when it is only on BSE
let built = new Map();   // the ones with a page already made: { view } says whether it has an overview
let turn = 0;            // which company was asked for last
let page = null;
let poll = 0;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const day = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const month = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" }).replace("Sept", "Sep");
const plain = (row) => row.replace(/\s*\+$/, ""); // Screener marks rows that open with a "+"
const getJson = (url, init) => fetch(url, init).then((r) => r.json());

// Swap the whole view, letting the browser carry the ticker from one to the other.
function swap(render) {
  if (!document.startViewTransition || calm || !app.firstElementChild) { render(); return; } // the first view has nothing to move from
  const t = document.startViewTransition(render);
  // a hidden tab skips the animation; the view has still been swapped
  for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch(() => {});
}

function go(path, replace) {
  if (location.pathname + location.search !== BASE + path) history[replace ? "replaceState" : "pushState"]({}, "", BASE + path);
  route();
}

const WAYS = ["latest", "sectors", "find", "compare"], ways = document.getElementById("ways"); let more = null; // the pages in explore.js
ways.addEventListener("click", (e) => { const a = e.target.closest("a"); if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); go(`/${a.dataset.w}`); scrollTo(0, 0); } });
async function route() {
  closeSheet();
  leaveBar();
  clearTimeout(poll);
  const ticker = decodeURIComponent(location.pathname.slice(BASE.length + 1)).toUpperCase();
  const way = ticker.toLowerCase(); ways.hidden = !!ticker && !WAYS.includes(way);
  ways.querySelectorAll("a").forEach((a) => (a.dataset.w === way ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (!ticker) { page = null; swap(home); return; }
  if (WAYS.includes(way)) { page = null; turn++; shareBtn.hidden = true; more ||= (await import(`./explore.js?v=${document.documentElement.dataset.x || ""}`)).default({ app, go, esc, inr, moved, nice, read, tickers, built, BASE, V, unitSay, yearOf, nameOf, calm, chart, bindCharts: bindOverview }); more[way](); return; }
  const hit = tickers.find((c) => c[0] === ticker) || tickers.find((c) => c[2] === ticker);
  if (!hit) { go("/", true); return; }
  if (hit[0] !== ticker) { go(`/${encodeURIComponent(hit[0])}`, true); return; }
  open(hit);
}

/* everything held on a company: what is saved opens at once, and a company with nothing but numbers also gets today's */
const KEYS = { "Quarterly results": "quarters", "Profit and loss": "profit-loss", "Balance sheet": "balance-sheet", "Cash flow": "cash-flow", Ratios: "ratios", Shareholding: "shareholding" };
const keyed = (n) => (n?.tables ? { ...n, tables: Array.isArray(n.tables) ? Object.fromEntries(n.tables.map((t) => [KEYS[t.title], t])) : n.tables } : null);
const read = (url, ms = 20000) => fetch(url, { signal: AbortSignal.timeout(ms) }).then(async (r) => (r.ok ? { n: await r.json() } : { none: r.status === 404 })).catch(() => ({}));
async function open(hit) {
  const ticker = hit[0], t = encodeURIComponent(ticker), have = built.get(ticker), mine = ++turn, here = () => mine === turn;
  if (have) {
    const [d, v] = await Promise.all([read(`${BASE}/data/${t}.json${V}`), have.view ? read(`${BASE}/view/${t}.json${V}`) : {}]);
    if (!here()) return;
    if (!d.n) return swap(() => stuck(hit, () => open(hit)));
    const numbers = d.n.numbers || (PUBLIC ? null : (await read(`/api/numbers/${t}`, 30000)).n);
    if (here()) swap(() => company(hit, { promises: d.n.counts ? d.n : null, view: v.n || null, numbers: keyed(numbers) }));
    return;
  }
  if (!PUBLIC) {
    const st = await getJson(`/api/status/${t}`).catch(() => ({}));
    if (!here()) return;
    if (st.state === "building") return swap(() => wait(hit));
  }
  let shown = null, drawn = false;
  const put = (n) => { if (!here() || (shown && JSON.stringify(shown.tables) === JSON.stringify(n.tables))) return; const first = !shown; shown = n; const c = { promises: null, view: null, numbers: keyed(n) }; if (first) swap(() => company(hit, c)); else if (!app.querySelector(".co2.used")) company(hit, c, true); };
  const soft = setTimeout(() => { if (here() && !shown) { drawn = true; swap(() => ghost(hit)); } }, 250); // only when there is a wait worth showing
  const live = PUBLIC ? (LIVE ? read(`${LIVE}/${t}`, 15000) : Promise.resolve({ none: true })) : read(`/api/numbers/${t}`, 30000);
  const saved = PUBLIC ? await read(`${BASE}/numbers/${t}.json${V}`, 8000) : {};
  if (saved.n) { clearTimeout(soft); put(saved.n); }
  const now = await live; clearTimeout(soft);
  if (now.n) put(now.n); else if (!shown && here()) swap(() => stuck(hit, now.none ? null : () => open(hit)));
}
const headOf = ([ticker, name]) => `<p class="tk2">${esc(ticker)}</p><h1 class="name">${esc(name.replace(/ (Limited|Ltd\.?)$/i, ""))}</h1>`;
function bare(hit, html) { page = null; document.title = `${hit[1]}: Vaada`; shareBtn.hidden = true; app.innerHTML = `<section class="result co2">${headOf(hit)}${html}</section>`; scrollTo(0, 0); const root = app.firstElementChild; requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("in"))); return root; }
function ghost(hit) { bare(hit, `<div class="panel here" aria-busy="true">${GHOST}</div>`); }
function stuck(hit, again) { const r = bare(hit, `<div class="panel here"><h2 class="step">${again ? "Could not reach the numbers" : "No numbers on record"}</h2>${again ? `<button type="button" class="go">Try again</button>` : ""}</div>`); r.querySelector(".go")?.addEventListener("click", again); }

/* a company not read yet: read it now, and say where it has got to */
const FAIL = { "sign-in": "Claude is signed out", "no-calls": "No earnings calls on record" };
function wait([ticker, company]) {
  document.title = `${company}: Vaada`;
  shareBtn.hidden = true;
  app.innerHTML = `<section class="result waiting in"><p class="co"><span class="tk">${esc(ticker)}</span>${esc(company)}</p><h1 class="step" id="step"></h1><div class="meter"><i class="fill" id="fill"></i></div></section>`;
  const step = document.getElementById("step");
  const fill = document.getElementById("fill");
  let said = "";
  const say = (text, part, stopped) => {
    fill.style.setProperty("--p", part);
    fill.classList.toggle("stopped", Boolean(stopped));
    if (text === said) return;
    said = text;
    step.classList.add("out");
    setTimeout(() => { step.textContent = text; step.classList.remove("out"); }, calm ? 0 : 260);
  };
  const paint = (s) => {
    if (s.state === "failed") return say(FAIL[s.why] || "Could not finish", 0, true);
    if (s.step === "waiting") return say("In line", 0.02);
    if (s.step === "reading") return say(s.done ? `Read ${s.done} of ${s.total} calls` : `Reading ${s.total} calls`, 0.1 + 0.6 * (s.done / (s.total || 1)));
    if (s.step === "matching") return say("Matching promises to results", 0.78);
    if (s.step === "checking") return say("Checking every verdict", 0.92);
    return say("Finding the calls", 0.05);
  };
  const tick = async () => {
    if (!document.getElementById("fill")) return;
    const s = await getJson(`${BASE}/api/status/${encodeURIComponent(ticker)}`).catch(() => ({ state: "failed" }));
    if (s.state === "ready") { fill.style.setProperty("--p", 1); built.set(ticker, {}); setTimeout(() => route(), calm ? 0 : 700); return; }
    paint(s);
    if (s.state !== "failed") poll = setTimeout(tick, 2500);
  };
  getJson(`${BASE}/api/build/${encodeURIComponent(ticker)}`, { method: "POST" }).then((s) => {
    if (s.state === "ready") { built.set(ticker, {}); route(); return; }
    paint(s);
    if (s.state !== "failed") poll = setTimeout(tick, 2500);
  }).catch(() => say("Could not finish", 0, true));
  paint({});
}

// the shape of the page while its numbers are on the way
const GHOST = `<div class="ghost" aria-hidden="true"><i class="h"></i>${Array.from({ length: 9 }, (_, r) => `<div style="--i:${r}"><i style="--w:${[64, 118, 82, 126, 58, 104, 70, 96, 112][r]}px"></i>${"<i></i>".repeat(6)}</div>`).join("")}</div>`;

/* home */
function home() {
  document.title = "Vaada";
  shareBtn.hidden = true;
  app.innerHTML = `<section class="home"><form autocomplete="off"><input id="q" aria-label="Ticker" placeholder="Ticker" spellcheck="false" autocapitalize="characters" maxlength="14"></form><ul class="suggest" id="suggest"></ul></section>`;
  const q = document.getElementById("q");
  const list = document.getElementById("suggest");
  let on = 0;
  let shown = [];

  // An empty field offers the companies already read. Typing searches every listed company:
  // symbols that start with the text first, then names that start with it, then names that contain it.
  const match = () => {
    const t = q.value.trim().toUpperCase();
    const mine = t ? [] : watched().map((w) => tickers.find((c) => c[0] === w)).filter(Boolean);
    if (mine.length) return mine.slice(0, 12);
    const big = [...built.keys()]; // biggest company first
    if (!t) return big.map((k) => tickers.find((c) => c[0] === k)).filter(Boolean).slice(0, 6);
    const rank = (c) => {
      const name = c[1].toUpperCase();
      if (c[0] === t || c[2] === t) return 0; // c[2]: BSE code
      const known = t.length > 2 && BRANDS[c[0]]?.split("|").find((b) => b.startsWith(t)); if (known) return known === t ? 0 : 2;
      if (c[0].startsWith(t)) return 1;
      if (name.startsWith(t)) return t.length > 2 ? 1 : 2;
      if (name.includes(" " + t)) return 3;
      return name.includes(t) || c[0].includes(t) ? 4 : 9;
    };
    return tickers.map((c) => [rank(c), c]).filter((x) => x[0] < 9).sort((a, b) => (PUBLIC ? built.has(b[1][0]) - built.has(a[1][0]) : 0) || a[0] - b[0] || built.has(b[1][0]) - built.has(a[1][0]) || big.indexOf(a[1][0]) - big.indexOf(b[1][0]) || a[1][0].length - b[1][0].length).slice(0, 6).map((x) => x[1]);
  };
  const paint = (animate) => {
    shown = match();
    on = Math.min(on, Math.max(shown.length - 1, 0));
    list.innerHTML = shown.map((c, i) => `<li class="${i === on ? "on" : ""}${PUBLIC && !built.has(c[0]) ? " unread-co" : ""}" style="--i:${animate ? i : 0}"><button type="button" data-t="${esc(c[0])}"><b>${esc(c[0])}</b><span>${esc(c[1])}</span></button></li>`).join("");
  };
  const open = (ticker) => { q.value = ticker; go(`/${encodeURIComponent(ticker)}`); };
  const refuse = () => {
    const el = app.firstElementChild;
    el.classList.remove("no"); void el.offsetWidth; el.classList.add("no");
  };

  q.addEventListener("input", () => { on = 0; paint(false); });
  q.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      on = (on + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % (shown.length || 1);
      [...list.children].forEach((li, i) => li.classList.toggle("on", i === on));
    }
  });
  q.form.addEventListener("submit", (e) => { e.preventDefault(); shown[on] ? open(shown[on][0]) : refuse(); });
  list.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) open(b.dataset.t); });
  paint(true);
  q.focus({ preventScroll: true });
}

/* ---- the company ---- */
const num = (v) => { const x = parseFloat(String(v).replace(/,/g, "").replace("%", "")); return Number.isFinite(x) ? x : null; };
const inr = (x) => Number(x).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const withUnit = (v, unit) => (unit === "%" ? `${inr(v)}%` : unit === "Rs crore" ? `₹${inr(v)} crore` : unit.startsWith("US$") ? `$${inr(v)}${unit.slice(3).trim() ? ` ${unit.slice(3).trim()}` : ""}` : unit ? `${inr(v)} ${unit}` : inr(v));
// the unit sits back, the figure leads
const figure = (say) => { const m = /^(.*\d)( (?:crore|bn|million|lakh))$/.exec(say); return m ? `${esc(m[1])}<small>${m[2]}</small>` : esc(say).replace(/^-/, "\u2212"); };
const source = (x) => `<p class="by">${esc([x.speaker, x.role].filter(Boolean).join(", "))}${x.speaker ? "<br>" : ""}<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.quarter)} call, ${day(x.date)}</a></p>`;

// columns on a shared baseline. points: [{ label, v }], v null where nothing was reported: the gap stays a gap
function columns(points, on) {
  const vs = points.map((p) => p.v).filter((v) => v !== null);
  const hi = Math.max(0, ...vs), lo = Math.min(0, ...vs), span = hi - lo || 1;
  return `<div class="cols" style="--zero:${(hi / span).toFixed(4)}">${points.map((p, i) => p.v === null
    ? `<span class="col none"><em>${esc(p.label)}</em></span>`
    : `<button type="button" class="col${i === on ? " on" : ""}${p.v < 0 ? " under" : ""}" data-i="${i}" style="--h:${(Math.abs(p.v) / span).toFixed(4)};--i:${i}" aria-label="${esc(p.label)}: ${esc(p.say)}"><i></i><em>${esc(p.label)}</em></button>`).join("")}</div>`;
}


/* ---- overview ---- */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; // a period is FY26, Q2FY27 or, month by month, 2026-12
const nice = (p) => (p.length === 7 ? `${MON[+p.slice(5) - 1]} ${p.slice(0, 4)}` : p.length === 6 ? `${p.slice(0, 2)} ${p.slice(2)}` : p);
const yearOf = (p) => (p.length === 7 ? +p.slice(0, 4) * 12 + +p.slice(5) - 1 : p.length === 6 ? +p.slice(4) * 4 + +p[1] : +p.slice(2));
const nameOf = (n, q) => (q === 7 ? `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}` : q === 6 ? `Q${((n - 1) % 4) + 1}FY${String(Math.floor((n - 1) / 4)).padStart(2, "0")}` : `FY${String(n).padStart(2, "0")}`);
// every quarter from the first to the last has its place; one that was not reported stays empty
function steps(points) {
  const q = points[0].period.length, by = new Map(points.map((p) => [yearOf(p.period), p])), out = [];
  for (let n = yearOf(points[0].period); n <= yearOf(points.at(-1).period); n++) out.push({ period: nameOf(n, q), p: by.get(n) || null });
  return out;
}
const unitSay = (v, unit) => { const m = v < 0 ? "\u2212" : "", n = inr(Math.abs(v)), s = m + n; return unit === "%" ? `${s}<small>%</small>` : unit === "₹" ? `${m}₹${n}` : unit.startsWith("₹ ") ? `${m}₹${n}<small>${esc(unit.slice(2))}</small>` : unit.startsWith("US$") ? `${m}$${n}<small>${esc(unit.slice(3).trim())}</small>` : `${s}${unit ? `<small>${esc(unit)}</small>` : ""}`; };

const charts = []; // what each drawn chart holds, by number
// names people know a company by that are not in its listed name: brands, short forms, old names
const BRANDS = { ETERNAL: "ZOMATO|BLINKIT|HYPERPURE", SWIGGY: "INSTAMART", POLICYBZR: "POLICYBAZAAR|POLICY BAZAAR|PAISABAZAAR", PAGEIND: "JOCKEY|SPEEDO", UBL: "KINGFISHER|HEINEKEN", UNITDSPR: "JOHNNIE WALKER|DIAGEO|MCDOWELL", NESTLEIND: "MAGGI|NESCAFE|KITKAT", TITAN: "TANISHQ|FASTRACK|CARATLANE|TITAN EYE", TRENT: "ZUDIO|WESTSIDE", EICHERMOT: "ROYAL ENFIELD|BULLET", ADANIENSOL: "ADANI TRANSMISSION", LTM: "LTIMINDTREE|MINDTREE|LTI", MOTHERSON: "MOTHERSON SUMI", ZYDUSLIFE: "CADILA", MFSL: "MAX LIFE|AXIS MAX LIFE", HINDUNILVR: "HUL|DOVE|SURF EXCEL", DRREDDY: "DR REDDY|DR. REDDY", PWL: "PHYSICS WALLAH|PW", CPPLUS: "CP PLUS", RBA: "BURGER KING", JUBLFOOD: "DOMINOS|DOMINO'S|POPEYES", DEVYANI: "KFC|PIZZA HUT", SAPPHIRE: "KFC|PIZZA HUT", WESTLIFE: "MCDONALDS|MCDONALD'S", TMPV: "JAGUAR|LAND ROVER|JLR", NAUKRI: "99ACRES|JEEVANSATHI|SHIKSHA", SAMMAANCAP: "INDIABULLS HOUSING", IDEA: "VI|VODAFONE", SBIN: "SBI", LT: "L&T|LARSEN", ABFRL: "PANTALOONS", DMART: "D-MART|D MART", PIDILITIND: "FEVICOL|FEVIKWIK", BRITANNIA: "GOOD DAY|MARIE GOLD", MARICO: "PARACHUTE|SAFFOLA", ITC: "AASHIRVAAD|SUNFEAST|CLASSMATE", TATACONSUM: "TATA TEA|TETLEY|TATA SALT" };
function chart({ name, note = "", unit, draw, points, color }) {
  if (!points?.length) return ""; // nothing reported, nothing drawn
  const s = steps(points), id = charts.push({ s, unit, points }) - 1, last = s.length - 1, n = s.length;
  const vs = points.map((p) => p.value), W = 360, H = 112;
  let body;
  if (draw === "line") {
    const lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || Math.abs(hi) || 1) * 0.14, x = (i) => 6 + (i / Math.max(n - 1, 1)) * (W - 12), y = (v) => 8 + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (H - 16);
    let d = "", up = false, over = "", was = -1; const dots = [];
    s.forEach((k, i) => { if (!k.p) return; if (was >= 0 && i - was > 1) over += `M${x(was).toFixed(1)} ${y(s[was].p.value).toFixed(1)}L${x(i).toFixed(1)} ${y(k.p.value).toFixed(1)}`; was = i; }); // across quarters nobody reported, a faint thread
    s.forEach((k, i) => { if (!k.p) { up = false; return; } d += `${up ? "L" : "M"}${x(i).toFixed(1)} ${y(k.p.value).toFixed(1)}`; if (!up && !s[i + 1]?.p) dots.push(i); up = true; });
    body = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${over ? `<path class="over" d="${over}"/>` : ""}<path pathLength="1" d="${d}"/></svg>${s.map((k, i) => (k.p ? `<button type="button" class="spot${i === last ? " on" : ""}${dots.includes(i) ? " lone" : ""}" data-i="${i}" style="left:${((x(i) / W) * 100).toFixed(2)}%;--y:${((y(k.p.value) / H) * 100).toFixed(2)}%;--w:${(100 / n).toFixed(2)}%" aria-label="${nice(k.period)}: ${esc(inr(k.p.value))}"></button>` : "")).join("")}`;
  } else {
    const hi = Math.max(0, ...vs), lo = Math.min(0, ...vs), span = hi - lo || 1;
    body = s.map((k, i) => (k.p ? `<button type="button" class="bar1${i === last ? " on" : ""}${k.p.value < 0 ? " neg" : ""}" data-i="${i}" style="--h:${(Math.abs(k.p.value) / span).toFixed(4)};--z:${(-lo / span).toFixed(4)};--i:${i}" aria-label="${nice(k.period)}: ${esc(inr(k.p.value))}"><i></i></button>` : `<span class="bar1"></span>`)).join("");
  }
  return `<article class="ch" data-c="${id}"><h3>${esc(name)}</h3><p class="val">${unitSay(s[last].p.value, unit)}</p><p class="per">${nice(s[last].period)}${note || s[last].p.side ? `<span>${esc(note || s[last].p.side)}</span>` : ""}</p><div class="plot ${draw}">${body}</div><p class="ends"><span>${nice(s[0].period)}</span><span>${nice(s[last].period)}</span></p><div class="proof"><div><div class="in-proof"></div></div></div></article>`;
}

// a ring, largest part first, dark to light
const tone = (i, n) => `color-mix(in oklab, var(--blue), #fff ${Math.round((i / Math.max(n, 3)) * 86)}%)`;
function ring(m) {
  const all = m.parts.reduce((a, p) => a + p.value, 0), R = 44, C = 2 * Math.PI * R, n = m.parts.length; let at = 0;
  const arcs = m.parts.map((p, i) => { const len = (p.value / all) * C, s = `<circle class="arc" data-i="${i}" r="${R}" cx="60" cy="60" stroke="${tone(i, n)}" stroke-dasharray="${Math.max(len - (n > 1 ? 1.6 : 0), 0.6).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-at).toFixed(2)}"/>`; at += len; return s; }).join("");
  const when = m.period.length > 6 ? m.period : nice(m.period);
  return `<article class="ring"><h3>${esc(m.title)}</h3><p class="per">${esc(when)}${m.note ? `<span>${esc(m.note)}</span>` : ""}</p><div class="both"><div class="disc"><svg viewBox="0 0 120 120" aria-hidden="true">${arcs}</svg><p>${inr(Math.round(m.parts[0].value * 10) / 10)}%</p></div><ul>${m.parts.map((p, i) => `<li data-i="${i}"${i ? "" : ' class="on"'}><i style="background:${tone(i, n)}"></i><span>${esc(p.name)}</span><b>${inr(Math.round(p.value * 10) / 10)}%</b></li>`).join("")}</ul></div>${m.url ? `<p class="by"><a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.label)}</a></p>` : ""}</article>`;
}

// figures the company files every month, each beside the same month a year earlier
function monthly(m) {
  const by = new Map(m.points.map((p) => [p[0], p[1]]));
  return chart({ name: m.name, unit: m.unit, draw: "bars", points: m.points.map(([period, value, url]) => { const was = by.get(`${period.slice(0, 4) - 1}${period.slice(4)}`); return { period, value, url, label: "Exchange filing", side: was ? `${moved(value, was)} in a year` : "" }; }) });
}

function overviewHtml(v) {
  const inc = v.lender || v.sector === "Insurance"; // lenders and insurers earn income, not sales
  const two = (arr) => `<div class="two">${arr.join("")}</div>`, part = (title, html) => (html ? `<section class="part"><h2>${title}</h2>${html}</section>` : "");
  const q = v.quarters.filter((x) => x.sales !== null), pts = (f) => q.map((x) => ({ period: x.period, value: f(x) })).filter((p) => p.value !== null);
  const results = [chart({ name: inc ? "Income" : "Sales", note: v.salesNote, unit: "₹ crore", draw: "bars", points: pts((x) => Math.round(x.sales)) }), chart({ name: "Net profit", unit: "₹ crore", draw: "bars", points: pts((x) => Math.round(x.profit)) }), chart({ name: `Profit kept from each ₹100 of ${inc ? "income" : "sales"}`, unit: "₹", draw: "line", points: pts((x) => +((x.profit / x.sales) * 100).toFixed(1)) }), v.ret && chart({ ...v.ret, draw: "line" })].filter(Boolean);
  const peers = v.peers.length > 1 ? `<div class="wide"><table class="riv"><thead><tr><th></th><th>${inc ? "Income" : "Sales"}, ₹ crore</th><th>3 year growth</th>${v.lender ? "" : "<th>Operating margin</th>"}<th>${v.lender ? "Return on equity" : "Return on capital"}</th><th>Price to earnings</th></tr></thead><tbody>${v.peers.map((p) => { const c = (x, u = "") => `<td>${x === null || x === undefined ? "" : `${String(inr(x)).replace("-", "\u2212")}${u}`}</td>`; return `<tr data-t="${esc(p.ticker)}"${p.ticker === v.ticker ? ' class="on"' : ""}><th><button type="button">${esc(p.name.replace(/ (Limited|Ltd\.?)$/i, ""))}</button></th>${c(p.sales)}${c(p.growth, "%")}${v.lender ? "" : c(p.margin, "%")}${c(v.lender ? p.roe : p.roce, "%")}${c(p.pe)}</tr>`; }).join("")}</tbody></table></div><p class="next"><button type="button" data-vs="${esc([v.ticker, ...v.peers.map((p) => p.ticker).filter((t) => t !== v.ticker && built.get(t)?.view)].slice(0, 4).join(","))}">Compare</button></p>` : "";
  return `<div class="price"><div class="pline"></div><div class="spans" role="group"${(new Date(v.close.date) - new Date(v.prices[0][0])) / 864e5 < 400 ? " hidden" : ""}>${[["1", "1 year"], ["3", new Date(v.prices[0][0]).getTime() > new Date(v.close.date).getTime() - 1074 * 864e5 ? "All" : "3 years"]].map(([y, w]) => `<button type="button" data-y="${y}" aria-pressed="${y === "1"}">${w}</button>`).join("")}</div></div>
    <dl class="key">${v.ratios.map((r) => `<div><dt>${esc(r.name)}</dt><dd>${esc(typeof r.value === "number" ? inr(r.value) : r.value).replace("-", "\u2212")}${r.unit ? `<small>${r.unit}</small>` : ""}</dd></div>`).join("")}</dl>
    ${part("Results", two(results))}
    ${part("Month by month", v.monthly ? two(v.monthly.map(monthly)) : "")}
    ${part("Where sales come from", v.mix.length ? two([...v.mix.map(ring), ...(v.divisions || []).slice(0, 4 - (v.mix.length % 2)).map(chart)]) : "").replace("Where sales come from", v.lender ? (v.mix.some((m) => /^Loans/.test(m.title)) ? "What it lends" : "Where income comes from") : "Where sales come from")}
    ${part("How it runs", v.measures.length ? two(v.measures.map(chart)) : "")}
    ${part("Who it sells through", v.facts.some((f) => f.name === "Dealers") ? `<dl class="key facts3">${v.facts.map((f) => `<div><dt>${esc(f.name)}</dt><dd>${esc(typeof f.value === "number" ? inr(f.value) : f.value)}</dd></div>`).join("")}</dl><p class="by"><a href="${esc(v.facts[0].url)}" target="_blank" rel="noopener">${esc(v.facts[0].label)}</a></p>` : "")}
    ${part("Rivals", peers)}
    ${part("Owners", v.owners ? `<div class="two one">${ring({ ...v.owners, title: "" })}</div>` : "")}
    ${part("The story so far", storyHtml(v.story || []))}`;
}

// how the company became what it is: newest first, each year written once
function storyHtml(xs, keep = 6) {
  const cut = xs.length > keep + 1, year = (x) => x?.date.slice(0, 4);
  return xs.length ? `<ol class="whos story">${xs.map((x, i) => `<li class="${cut && i >= keep ? "rest " : ""}who"><button type="button" class="wrow" aria-expanded="false"><span class="yr">${year(x) === year(xs[i - 1]) ? "" : year(x)}</span><span class="w1">${esc(x.what)}</span></button><div class="more"><div><div class="inner"><div class="wide1">${x.more ? `<p>${esc(x.more)}</p>` : ""}<p class="by"><span>${x.date.length > 7 ? day(x.date) : x.date.length > 4 ? month(`${x.date}-01`) : x.date}</span>${x.from.map(([url, name]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a>`).join("")}</p></div></div></div></div></li>`).join("")}</ol>${cut ? `<p class="next"><button type="button" class="unfold">${xs.length - keep} more</button></p>` : ""}` : "";
}

const rupees = (p) => `₹${p.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, moved = (p, from) => { const ch = ((p - from) / from) * 100; const n = Math.abs(ch).toFixed(1); return `${n === "0.0" ? "" : ch < 0 ? "\u2212" : "+"}${n}%`; };
const IST = { timeZone: "Asia/Kolkata" }, clock = (t) => new Date(t * 1000).toLocaleTimeString("en-GB", { ...IST, hour: "numeric", minute: "2-digit", hour12: true }), dateOf = (t) => new Date(t * 1000).toLocaleDateString("en-CA", IST);

// the price as it is now: asked for when the page opens, then twice a minute while the market is open and someone is looking
let beat;
function livePrice(ticker, root, use) {
  clearTimeout(beat); if (!PUBLIC || !LIVE) return;
  const ask = async () => { const { n } = await read(`${LIVE}/price/${encodeURIComponent(ticker)}`, 8000); if (!root.isConnected) return; if (n?.price > 0 || !root.dataset.asked) use(n?.price > 0 ? n : null); root.dataset.asked = ""; beat = setTimeout(next, n?.open ? 30000 : 300000); };
  const next = () => { if (!root.isConnected) return; if (document.hidden) document.addEventListener("visibilitychange", next, { once: true }); else ask(); };
  ask();
}

// the price: one line, and a finger on it
function priceLine(box, v, head) {
  const el = box.querySelector(".pline"); let years = 1, set = [];
  // a company that listed less than a year, or three years, ago says since when instead
  const ago = (y) => { const d = new Date(v.close.date); d.setFullYear(d.getFullYear() - y); return +d + 21 * 864e5; }, first = +new Date(v.prices[0][0]), short = () => first > ago(years);
  const DAY = 0; let live = null, hover = false;
  const show = (i) => {
    const [d, p] = set[i], last = i === set.length - 1, now = live?.open ? clock(live.at) : day(v.close.date);
    head.querySelector(".now").textContent = rupees(p); head.querySelector(".chg").textContent = moved(p, years === DAY ? live.before : set[0][1]);
    head.querySelector(".since").textContent = years === DAY ? (last ? now : clock(d)) : !last ? `${day(set[0][0])} to ${day(d)}` : short() ? `Since ${day(set[0][0])}` : `${years === 1 ? "1 year" : "3 years"} to ${now}`;
  };
  const draw = () => {
    const end = new Date(v.close.date), from = new Date(end); from.setFullYear(end.getFullYear() - years);
    set = years === DAY ? [...live.points.filter((p) => p[0] < live.at), [live.at, live.price]] : v.prices.filter((p) => new Date(p[0]) >= from);
    const ps = set.map((p) => p[1]), lo = Math.min(...ps), hi = Math.max(...ps), W = 1000, H = 260, at = (d) => (years === DAY ? d : +new Date(d)), t0 = at(set[0][0]), t1 = at(set.at(-1)[0]);
    const x = (d) => ((at(d) - t0) / (t1 - t0)) * W, y = (p) => 14 + (1 - (p - lo) / (hi - lo || 1)) * (H - 28);
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="${set.map(([d, p], i) => `${i ? "L" : "M"}${x(d).toFixed(1)} ${y(p).toFixed(1)}`).join("")}"/></svg><i class="hair" hidden></i><i class="dot"></i>`;
    el.at = (i) => [(x(set[i][0]) / W) * 100, (y(set[i][1]) / H) * 100];
    place(set.length - 1); show(set.length - 1); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("drawn-in")));
  };
  const place = (i, hair) => { const [a, b] = el.at(i), dot = el.querySelector(".dot"), h = el.querySelector(".hair"); dot.style.left = h.style.left = `${a}%`; dot.style.top = `${b}%`; h.hidden = !hair; };
  el.addEventListener("pointermove", (e) => { const r = el.getBoundingClientRect(), f = (Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1)) * 100; let best = 0; set.forEach((_, i) => { if (Math.abs(el.at(i)[0] - f) < Math.abs(el.at(best)[0] - f)) best = i; }); hover = true; place(best, true); show(best); });
  el.addEventListener("pointerleave", () => { hover = false; place(set.length - 1); show(set.length - 1); });
  box.querySelector(".spans").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b || +b.dataset.y === years) return; years = +b.dataset.y; box.querySelectorAll(".spans button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); el.classList.remove("drawn-in"); draw(); });
  draw();
  // a newer price takes the last place on the line, and what hangs on the price moves with it
  const close = v.close.price, key = (name) => [...box.querySelectorAll(".key:not(.facts3) > div")].find((x) => x.firstElementChild.textContent === name)?.lastElementChild.firstChild, hangs = [["Market value", 1], ["Price to earnings", 1], ["Price to book", 1], ["Dividend yield", -1]].map(([name, way]) => [key(name), way, v.ratios.find((x) => x.name === name)?.value]).filter((x) => x[0]);
  return (n) => {
    if (!n || n.price / close < 0.7 || n.price / close > 1.4) return; // a split since the last close, or a wrong price: the saved one stays
    live = n; const d = dateOf(n.at); if (d < v.close.date) return void (live = null);
    v.prices = [...v.prices.filter((p) => p[0] < d && p[0] !== v.soon), [d, n.price]]; v.soon = d; v.close = { date: d, price: n.price };
    for (const [node, way, was] of hangs) node.textContent = typeof was === "string" ? `₹${Math.round((+was.replace(/[^\d.]/g, "") * n.price) / close).toLocaleString("en-IN")}` : inr(+(was * (n.price / close) ** way).toFixed(way > 0 ? 1 : 2));
    const spans = box.querySelector(".spans"); if (!spans.querySelector('[data-y="0"]') && n.points.length > 2) { spans.insertAdjacentHTML("afterbegin", `<button type="button" data-y="0" aria-pressed="false">Today</button>`); if (spans.hidden) { spans.hidden = false; spans.querySelector('[data-y="3"]').remove(); spans.querySelector('[data-y="1"]').textContent = "All"; } }
    if (!n.open) { const b = spans.querySelector('[data-y="0"]'); if (b) b.textContent = "1 day"; }
    if (!hover) draw();
  };
}

function bindOverview(box) {
  const point = (art, i) => { const c = charts[+art.dataset.c], k = c.s[i]; art.querySelector(".val").innerHTML = unitSay(k.p.value, c.unit); art.querySelector(".per").firstChild.textContent = nice(k.period); if (c.points.some((x) => x.side)) { const sp = art.querySelector(".per"); sp.querySelector("span")?.remove(); if (k.p.side) sp.insertAdjacentHTML("beforeend", `<span>${esc(k.p.side)}</span>`); } art.querySelectorAll(".on").forEach((b) => b.classList.remove("on")); art.querySelector(`[data-i="${i}"]`).classList.add("on"); return k; };
  box.addEventListener("pointerover", (e) => {
    const b = e.target.closest(".ch [data-i]"); if (b && e.pointerType === "mouse" && !b.closest(".ch").classList.contains("open")) point(b.closest(".ch"), +b.dataset.i);
    const r = e.target.closest(".ring [data-i]"); if (r) slice(r);
  });
  box.addEventListener("pointerout", (e) => { const art = e.target.closest(".ch"); if (art && !art.contains(e.relatedTarget) && !art.classList.contains("open")) point(art, charts[+art.dataset.c].s.length - 1); });
  const slice = (r) => { const art = r.closest(".ring"), i = r.dataset.i; art.querySelectorAll("li").forEach((li) => li.classList.toggle("on", li.dataset.i === i)); art.querySelectorAll(".arc").forEach((a) => a.classList.toggle("up", a.dataset.i === i)); art.querySelector(".disc p").textContent = art.querySelector(`li[data-i="${i}"] b`).textContent; };
  box.addEventListener("click", (e) => {
    const r = e.target.closest(".ring [data-i]"); if (r) return slice(r);
    const vs = e.target.closest("[data-vs]"); if (vs) { go(`/compare?c=${vs.dataset.vs.split(",").map(encodeURIComponent).join(",")}`); scrollTo(0, 0); return; }
    const riv = e.target.closest(".riv tr[data-t]"); if (riv && !riv.classList.contains("on")) return go(`/${encodeURIComponent(riv.dataset.t)}`);
    const b = e.target.closest(".ch [data-i]"); if (!b) return;
    const art = b.closest(".ch"), i = +b.dataset.i, k = point(art, i); if (!k.p.url) return;
    const same = art.classList.contains("open") && art.dataset.open === String(i);
    box.querySelectorAll(".ch.open").forEach((o) => { if (o !== art || same) o.classList.remove("open"); });
    if (same) return;
    art.dataset.open = i;
    const table = /\d.*\s\d.*\s\d/.test(k.p.quote || "") && !/[a-z]{3,} [a-z]{2,} [a-z]{2,}/.test(k.p.quote); // a row lifted from a table says less than its page does
    art.querySelector(".in-proof").innerHTML = `${k.p.quote && !table ? `<blockquote>${esc(k.p.quote)}</blockquote>` : ""}<p class="by"><a href="${esc(k.p.url)}" target="_blank" rel="noopener">${esc(k.p.label)}</a></p>`;
    art.classList.add("open");
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("seen"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  box.querySelectorAll(".ch, .ring, .key, .wide").forEach((x) => io.observe(x));
}

/* numbers: one statement at a time, one line of it drawn */
const SHORT = { quarters: "Quarters", "profit-loss": "Years", "balance-sheet": "Balance sheet", "cash-flow": "Cash flow", ratios: "Ratios", shareholding: "Owners" };
const MAIN = {
  quarters: ["Sales", "Revenue", "Operating Profit", "OPM %", "Net Profit", "EPS in Rs", "Gross NPA %", "Net NPA %"],
  "profit-loss": ["Sales", "Revenue", "Operating Profit", "OPM %", "Net Profit", "EPS in Rs", "Dividend Payout %"],
  "balance-sheet": ["Equity Capital", "Reserves", "Borrowings", "Borrowing", "Deposits", "Fixed Assets", "Investments", "Total Assets"],
  "cash-flow": ["Cash from Operating Activity", "Cash from Investing Activity", "Cash from Financing Activity", "Free Cash Flow"],
  ratios: ["Debtor Days", "Inventory Days", "Working Capital Days", "ROCE %", "ROE %"],
  shareholding: ["Promoters", "FIIs", "DIIs", "Public"],
};
const PLAIN = { "OPM %": "Operating margin", "EPS in Rs": "Profit per share, ₹", "Dividend Payout %": "Paid as dividend", "ROCE %": "Return on capital", "ROE %": "Return on equity", FIIs: "Foreign funds", DIIs: "Indian funds", "Gross NPA %": "Gross bad loans", "Net NPA %": "Net bad loans", "Cash from Operating Activity": "From operations", "Cash from Investing Activity": "From investing", "Cash from Financing Activity": "From financing", "Free Cash Flow": "Free cash flow", "Fixed Assets": "Fixed assets", "Total Assets": "Total assets", "Equity Capital": "Share capital", "Operating Profit": "Operating profit", "Net Profit": "Net profit", "Debtor Days": "Days to collect", "Inventory Days": "Days of stock", "Working Capital Days": "Working capital days", "Financing Profit": "Financing profit" };
const lakhs = (v) => (/^-?[\d,]{5,}$/.test(v) ? Number(v.replace(/,/g, "")).toLocaleString("en-IN") : v); // 1,22,189, not 122,189
function numbersView(box, f0) {
  const f = { ...f0, tables: Object.fromEntries(Object.entries(f0.tables).map(([k, t]) => [k, { ...t, periods: t.periods.map((p) => (p === "TTM" ? "12 months" : p)), rows: t.rows.map((r) => ({ ...r, values: r.values.map(lakhs) })) }])) };
  const ids = Object.keys(SHORT).filter((id) => f.tables[id]);
  let id = ids[0], pick = 0, all = false;
  const rowsOf = () => { const rows = f.tables[id].rows.map((r) => ({ ...r, name: plain(r.name) })); const main = rows.filter((r) => MAIN[id].includes(r.name)); return all || !main.length ? rows : main; };
  const sayOf = (r, v) => {
    if (!v) return "";
    if (/%/.test(r.name) || /%$/.test(v)) return v.replace(/%?$/, "%");
    if (/^EPS/.test(r.name)) return `₹${v}`;
    if (/Days|CFO|Shareholders/.test(r.name) || id === "ratios" || id === "shareholding") return v;
    return `${v.startsWith("-") ? "-₹" + v.slice(1) : "₹" + v} crore`;
  };
  const draw = (first) => {
    const t = f.tables[id], rows = rowsOf(), n = innerWidth < 640 ? 4 : 8, from = Math.max(t.periods.length - n, 0);
    pick = Math.min(pick, rows.length - 1);
    const r = rows[pick], periods = t.periods.slice(from);
    const pts = periods.map((p, i) => ({ label: p, v: num(r.values[from + i]), say: sayOf(r, r.values[from + i]) }));
    let on = pts.length - 1; while (on > 0 && pts[on].v === null) on--;
    const more = f.tables[id].rows.length > rows.length || all;
    box.querySelector(".stmt").innerHTML = `<div class="drawn"><div class="what"><h3>${esc(PLAIN[r.name] || r.name)}</h3><p class="big">${figure(pts[on].say)}</p><p class="when">${esc(pts[on].label)}</p></div>${columns(pts, on)}</div>
      <table class="st-t"><thead><tr><th></th>${periods.map((p) => `<th>${esc(innerWidth < 640 ? p.replace(/ 20(\d\d)/, " $1").replace("12 months", "12 mo") : p)}</th>`).join("")}</tr></thead><tbody>${rows.map((x, i) => `<tr data-r="${i}"${i === pick ? ' class="on"' : ""}><th><button type="button">${esc(PLAIN[x.name] || x.name)}</button></th>${x.values.slice(from).map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>
      ${more ? `<button type="button" class="every">${all ? "Fewer lines" : "Every line"}</button>` : ""}`;
    box.querySelector(".stmt").classList.toggle("still", !first);
  };
  box.innerHTML = `<div class="which">${ids.map((x) => `<button type="button" data-id="${x}" aria-pressed="${x === id}">${SHORT[x]}</button>`).join("")}</div><div class="stmt"></div><p class="by"><a href="${esc(f.source)}" target="_blank" rel="noopener">${f.basis === "consolidated" ? "Consolidated" : "Standalone"}, ₹ crore</a></p>`;
  draw(true);
  box.addEventListener("click", (e) => {
    const w = e.target.closest(".which button"), tr = e.target.closest("tr[data-r]"), col = e.target.closest("button.col");
    if (w && w.dataset.id !== id) {
      id = w.dataset.id; pick = 0; all = false;
      box.querySelectorAll(".which button").forEach((b) => b.setAttribute("aria-pressed", String(b === w)));
      const s = box.querySelector(".stmt"); s.classList.add("gone-soft");
      setTimeout(() => { draw(true); requestAnimationFrame(() => s.classList.remove("gone-soft")); }, calm ? 0 : 200);
    } else if (tr) { pick = +tr.dataset.r; draw(false); box.querySelector(`tr[data-r="${pick}"] button`)?.focus({ preventScroll: true }); }
    else if (e.target.closest(".every")) { const name = rowsOf()[pick].name; all = !all; pick = Math.max(rowsOf().findIndex((r) => r.name === name), 0); draw(false); }
    else if (col) {
      box.querySelectorAll(".col.on").forEach((c) => c.classList.remove("on")); col.classList.add("on");
      const [label, say] = col.getAttribute("aria-label").split(": ");
      box.querySelector(".big").innerHTML = figure(say); box.querySelector(".when").textContent = label;
    }
  });
}

/* promises: the score, then the line */
function promisesHtml(d) {
  const callsAfter = (iso) => d.callDates.filter((x) => x > iso).length;
  const proof = (e) => e.table
    ? `<div class="ev num"><p class="fig">${esc(e.value)}</p><p class="by">${esc(plain(e.row))}, ${esc(e.period)}<br><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.table)}</a></p></div>`
    : `<div class="ev"><blockquote>${esc(e.quote)}</blockquote>${source(e)}</div>`;
  const did = (p) => {
    if (p.status === "pending") return `<p class="fact">${p.deadline ? `Due ${esc(p.deadline)}` : "Not due yet"}</p>`;
    if (p.status === "dropped") { const n = callsAfter(p.said.date); return `<p class="fact">Not mentioned in ${n} later call${n === 1 ? "" : "s"}</p>`; }
    return `<p class="fact">${esc(p.outcome)}</p>` + p.did.map(proof).join("");
  };
  const settled = d.promises.filter((p) => p.status !== "pending"), open = d.promises.filter((p) => p.status === "pending");
  let last = "";
  const rows = [...settled, ...open].map((p, i, all) => {
    const turn = i > 0 && i === settled.length, end = i === all.length - 1 || i === settled.length - 1;
    const m = month(p.said.date), label = m === last && !turn ? "" : m; last = m;
    return `<li class="p ${p.status}${turn ? " turn" : ""}${end ? " last" : ""}" data-s="${p.status}"><div>
      <button class="row" type="button" aria-expanded="false"><time>${label}</time><span class="dot"></span><span class="claim">${esc(p.claim)}</span><span class="st">${WORD[p.status]}</span></button>
      <div class="more"><div><div class="pair"><div class="said"><h3>Said</h3><blockquote class="fact">${esc(p.said.quote)}</blockquote>${source(p.said)}</div><div class="did"><h3>Did</h3>${did(p)}</div></div></div></div>
    </div></li>`;
  }).join("");
  const live = ORDER.filter((s) => d.counts[s]);
  return `<h2 class="score"><span class="n">${d.due ? d.counts.kept : d.counts.pending}</span>${d.due ? `<span class="of"> of </span>${d.due}<span class="word"> kept</span>` : `<span class="word"> pending</span>`}</h2>
    <div class="meter">${live.map((s, i) => `<i class="${s}" style="--n:${d.counts[s]};--i:${i}"></i>`).join("")}</div>
    <div class="tally">${live.map((s) => `<button type="button" data-f="${s}" aria-pressed="false"><b>${d.counts[s]}</b>${s}</button>`).join("")}</div>
    <ol class="line">${rows}</ol>`;
}
function bindPromises(box, d) {
  const line = box.querySelector(".line");
  let batch = 0, timer = 0, started = false;
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.querySelector(".row").style.setProperty("--d", `${batch++ * 55}ms`); e.target.classList.add("seen"); seen.unobserve(e.target); }
    clearTimeout(timer); timer = setTimeout(() => { batch = 0; }, 120);
  }, { rootMargin: "0px 0px -6% 0px" });
  line.addEventListener("click", (e) => {
    const row = e.target.closest(".row"); if (!row) return;
    const li = row.closest(".p"), was = li.classList.contains("open");
    line.querySelectorAll(".p.open").forEach((x) => { x.classList.remove("open"); x.querySelector(".row").setAttribute("aria-expanded", "false"); });
    if (!was) { li.classList.add("open"); row.setAttribute("aria-expanded", "true"); row.style.setProperty("--d", "0ms"); }
    line.classList.toggle("has-open", !was);
  });
  box.querySelector(".tally").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const f = b.getAttribute("aria-pressed") === "true" ? "" : b.dataset.f;
    box.querySelectorAll(".tally button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.f === f)));
    const kept = [...line.querySelectorAll(".p")].filter((li) => {
      const gone = Boolean(f) && li.dataset.s !== f;
      li.classList.toggle("gone", gone); li.classList.remove("last");
      if (gone) li.classList.remove("open"); else li.classList.add("seen");
      return !gone;
    });
    kept.at(-1)?.classList.add("last");
    if (!f) line.querySelector(".turn")?.previousElementSibling?.classList.add("last");
    line.classList.toggle("only", Boolean(f));
    line.classList.toggle("has-open", Boolean(line.querySelector(".p.open")));
  });
  return () => { if (started) return; started = true; countUp(box.querySelector(".n"), d.due ? d.counts.kept : d.counts.pending); line.querySelectorAll(".p").forEach((li) => seen.observe(li)); };
}

// The people: who runs it, what they did before, who came and went, and where each case stands
function peopleHtml(t, company) {
  const by = (x) => `<p class="by"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a></p>`;
  const when = (s) => (/^\d{4}-\d\d(-\d\d)?$/.test(s) ? month(s.slice(0, 7) + "-01") : s || "");
  const row = (a, b, c, inside) => `<li class="who"><button type="button" class="wrow" aria-expanded="false"><span class="w1">${a}</span><span class="w2">${b}</span>${c ? `<span class="w3">${c}</span>` : ""}</button><div class="more"><div><div class="inner">${inside}</div></div></div></li>`;
  const bit = (h, xs) => (xs.length ? `<div><h3>${h}</h3>${xs.map((x) => `<p>${x.html}</p>`).join("")}</div>` : "");
  const all = (...xs) => `<p class="by from">${[...new Map(xs.flat().filter((x) => x?.url).map((x) => [x.url, x])).values()].map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join("")}</p>`; // each document once, under everything it proves
  const chair = (p) => /^(non-executive |part-time |independent )*chair/i.test(p.role), outside = (p) => !chair(p) && (p.kind === "independent" || /^non-executive/i.test(p.role)); // the chair always comes with those who run it
  const run = t.people.filter((p) => !outside(p)), watch = t.people.filter(outside);
  const person = (p) => row(esc(p.name), esc(p.role), p.since ? `Since ${esc(p.since)}` : p.joined ? `Joined ${esc(p.joined)}` : "", [
    bit("Before", (p.before || []).map((x) => ({ of: x, html: `${esc(x.what)}${x.years && !/\b(19|20)\d\d\b/.test(x.what) ? ` <i>${esc(x.years)}</i>` : ""}` }))),
    bit("Studied", p.studied ? [{ of: p.studied, html: esc(p.studied.what) }] : []),
    bit("Pay", p.pay ? [{ of: p.pay, html: `${p.pay.crore ? `₹${inr(p.pay.crore)} crore` : p.pay.usd ? `US$ ${inr(p.pay.usd)} million` : "None"} <i>${esc(p.pay.year)}</i>` }] : []),
    bit("Family here", (p.family || []).map((x) => ({ of: x, html: `${esc(x.who)} <i>${esc(x.relation)}</i>` }))),
    bit("Also on the board of", (p.boards || []).map((x) => ({ of: x, html: esc(x.company) })))].join("") + all(p.before || [], p.studied, p.pay, p.family || [], p.boards || [], p));
  const part = (title, html) => (html ? `<section class="part"><h2>${title}</h2>${html}</section>` : ""), ul = (xs, keep = 99) => { const cut = xs.length > keep + 1; return xs.length ? `<ul class="whos">${xs.map((x, i) => (cut && i >= keep ? x.replace('class="who', 'class="rest who') : x)).join("")}</ul>${cut ? `<p class="next"><button type="button" class="unfold">${xs.length - keep} more</button></p>` : ""}` : ""; };
  const money = (n) => (n >= 1 ? `₹${inr(n >= 100 ? Math.round(n) : n)}<small> crore</small>` : `₹${inr(Math.round(n * 100))}<small> lakh</small>`), side = (x) => `${x.crore ? `<b>${x.show ? esc(x.show) : money(x.crore)}</b>` : ""}${when(x.when || x.statusDate || x.started)}`;
  const signs = [...(t.signs || [])].sort((a, b) => (a.crore || 1e9) < (b.crore || 1e9) ? 1 : (a.crore || 1e9) > (b.crore || 1e9) ? -1 : 0).map((x) => `<li class="who sign"><button type="button" class="wrow" data-to="${esc(x.to)}"><span class="w1">${esc(x.say)}</span>${x.now ? `<span class="w2">${esc(x.now)}</span>` : ""}<span class="w3">${side(x)}</span></button></li>`);
  const sh = t.shares || {}, none = (n) => (n ? money(n) : "None"), deals = [sh.pledged !== undefined && ["Main owners\u2019 shares pledged", sh.pledged ? `${inr(sh.pledged)}<small>%</small>` : "None"], sh.bought !== null && sh.bought !== undefined && ["Insiders bought, 1 year", none(sh.bought)], sh.sold !== null && sh.sold !== undefined && ["Insiders sold, 1 year", none(sh.sold)]].filter(Boolean);
  const VERB = { joined: "Joined as", left: "Left as", moved: "Became" }, first = (s) => s.toLowerCase().split(" ")[0];
  return part("Warning signs", ul(signs, 4)) + part("Who runs it", ul(run.map(person))) + part("Who watches over it", ul(watch.map(person)))
    + part("Who came and went", ul(t.changes.map((x) => row(esc(x.name), `${VERB[x.what] || ""} ${esc(x.role)}`, when(x.date), `<div>${x.why ? `<p>${esc(x.why)}</p>` : `<blockquote>${esc(x.quote)}</blockquote>`}${by(x)}</div>`))))
    + part("Their shares", deals.length ? `<dl class="key">${deals.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>` : "")
    + part("Cases and penalties", ul(t.cases.map((x) => (x.red ? (h) => h.replace('class="who"', 'class="who red"') : (h) => h)(row(esc(x.what.replace(/\.$/, "")), esc(x.status.replace(/\.$/, "")), side(x), `${x.story ? `<div class="wide1"><p>${esc(x.story)}</p></div>` : ""}${/^company$/i.test(x.about) || first(x.about) === first(company) && !/,|;| and /.test(x.about) ? "" : bit("About", [{ of: x, html: esc(x.about) }])}<div><h3>Heard by</h3><p>${esc(x.by)}</p></div>${x.amount ? `<div><h3>Amount</h3><p>${esc(x.amount)}</p></div>` : ""}${all(x, x.also || [], x.named)}`))), 5))
    + part("Auditor", t.auditor ? ul([row(esc(t.auditor.name), { clean: "Clean opinion", qualified: "Qualified opinion", emphasis: "Clean opinion, with a point to note" }[t.auditor.opinion] || "", t.auditor.since ? `Since ${esc(t.auditor.since)}` : "", `<div>${t.auditor.note && t.auditor.opinion !== "clean" ? `<p>${esc(t.auditor.note)}</p>` : ""}${by(t.auditor)}</div>`).replace('class="who"', t.auditor.opinion === "clean" ? 'class="who"' : 'class="who red"')]) : "");
}
function bindPeople(box) {
  box.addEventListener("click", (e) => {
    const more = e.target.closest(".unfold"), unfold = (list) => { list.classList.add("full"); list.nextElementSibling?.remove(); };
    if (more) return unfold(more.parentElement.previousElementSibling);
    const b = e.target.closest(".wrow"); if (!b) return;
    if (b.dataset.to) { // a warning sign leads to the full account further down
      const [what, n] = b.dataset.to.split(":"), part = [...box.querySelectorAll(".part")].find((p) => p.firstElementChild.textContent === { case: "Cases and penalties", change: "Who came and went", auditor: "Auditor", shares: "Their shares" }[what]), li = part?.querySelectorAll(".who")[n || 0];
      if (li?.classList.contains("rest")) unfold(li.parentElement);
      if (li && !li.classList.contains("open")) li.firstElementChild.click();
      return (li || part)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    }
    const li = b.parentElement, was = li.classList.contains("open");
    box.querySelectorAll(".who.open").forEach((x) => { x.classList.remove("open"); x.firstElementChild.setAttribute("aria-expanded", "false"); });
    if (!was) { li.classList.add("open"); b.setAttribute("aria-expanded", "true"); }
  });
}

const watched = () => { try { return JSON.parse(localStorage.getItem("watch")) || []; } catch { return []; } }; // kept on this device only
function company(hit, c, quiet) {
  const [ticker, name] = hit;
  const d = c.promises, v = c.view, f = c.numbers;
  page = d; charts.length = 0;
  if (v) v.ticker = ticker;
  document.title = `${name}: Vaada`;
  const views = [v && ["overview", "Overview"], f && ["numbers", "Numbers"], v?.people && ["people", "People"], (d || !PUBLIC) && ["promises", "Promises"]].filter(Boolean);
  app.innerHTML = `<section class="result co2">
    <p class="tk2">${esc(ticker)}<button type="button" class="star" aria-label="Watch" aria-pressed="${watched().includes(ticker)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 3 1.1-6.1L3.200 9.600l6.1-.8z"/></svg></button></p>
    <h1 class="name">${esc(name.replace(/ (Limited|Ltd\.?)$/i, ""))}</h1>
    ${v ? `<p class="about">${esc(v.about)}</p><div class="quote"><span class="now"></span><span class="chg"></span><span class="since"></span></div>` : PUBLIC && LIVE ? `<div class="quote waits"><span class="now">\u00a0</span><span class="chg"></span><span class="since"></span></div>` : ""}
    ${views.length > 1 ? `<div class="views" role="tablist">${views.map(([x, w], i) => `<button type="button" role="tab" data-v="${x}" aria-selected="${!i}">${w}</button>`).join("")}</div>` : ""}
    ${views.map(([x], i) => `<div class="panel" data-p="${x}"${i ? " hidden" : ""}></div>`).join("") || `<p class="about">Nothing on record</p>`}
  </section>`;
  shareBtn.hidden = !d;
  if (!quiet) scrollTo(0, 0);
  follow(name.replace(/ (Limited|Ltd\.?)$/i, ""), v);
  const root = app.firstElementChild, box = (v) => root.querySelector(`[data-p="${v}"]`), arrive = {};
  if (v) { box("overview").innerHTML = overviewHtml(v); bindPeople(box("overview")); const move = priceLine(box("overview"), v, root.querySelector(".quote")); livePrice(ticker, root, (n) => { move(n); if (n && hereBtn.lastElementChild.tagName === "SPAN") hereBtn.lastElementChild.textContent = rupees(v.close.price); }); bindOverview(box("overview")); }
  else livePrice(ticker, root, (n) => { const q = root.querySelector(".quote"); if (!n) return q.classList.contains("waits") && q.remove(); if (!q) return; q.querySelector(".now").textContent = rupees(n.price); q.querySelector(".chg").textContent = moved(n.price, n.before); q.querySelector(".since").textContent = n.open ? clock(n.at) : day(dateOf(n.at)); q.classList.remove("waits"); });
  if (d) { box("promises").innerHTML = promisesHtml(d); arrive.promises = bindPromises(box("promises"), d); }
  else if (!PUBLIC) { box("promises").innerHTML = `<h2 class="step">Calls not read yet</h2><button type="button" class="go">Connect Claude</button>`; box("promises").querySelector(".go").addEventListener("click", () => swap(() => wait(hit))); }
  if (f) {
    box("numbers").innerHTML = `<div></div><p class="next"><button type="button">Excel</button></p>`; numbersView(box("numbers").firstElementChild, f);
    box("numbers").lastElementChild.addEventListener("click", async (e) => { if (e.target.closest("button")) (await import(`./excel.js?v=${document.documentElement.dataset.x || ""}`)).default({ ticker, v, f, nice, order: yearOf, plain }); });
  }
  const star = root.querySelector(".star"); star?.addEventListener("click", () => { const now = watched(), on = !now.includes(ticker); localStorage.setItem("watch", JSON.stringify(on ? [ticker, ...now] : now.filter((t) => t !== ticker))); star.setAttribute("aria-pressed", String(on)); });
  if (v?.people) { box("people").innerHTML = peopleHtml(v.people, name); bindPeople(box("people")); }
  root.addEventListener("click", () => root.classList.add("used"), { once: true });
  let view = views[0]?.[0];
  const enter = (v) => { const el = box(v); requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add("here"); arrive[v]?.(); })); };
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("in")));
  if (view) setTimeout(() => enter(view), calm || quiet ? 0 : 420);
  root.querySelector(".views")?.addEventListener("click", (e) => {
    const to = e.target.closest("button")?.dataset.v;
    if (!to || to === view) return;
    const from = box(view); view = to;
    root.querySelectorAll(".views button").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.v === to)));
    from.classList.remove("here");
    setTimeout(() => { from.hidden = true; box(to).hidden = false; enter(to); }, calm ? 0 : 220);
  });
}

// once the company's name has scrolled away, it waits in the bar with its price; a tap goes back up
const hereBtn = document.getElementById("atbar"), bar = hereBtn.parentElement; let eye;
function follow(name, v) {
  leaveBar();
  hereBtn.innerHTML = `<b>${esc(name)}</b>${v ? `<span>₹${v.close.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>` : ""}`;
  const h = app.querySelector(".name"); if (!h) return;
  eye = new IntersectionObserver(([e]) => { const past = h.isConnected && !e.isIntersecting && e.boundingClientRect.top < 60; bar.classList.toggle("past", past); hereBtn.tabIndex = past ? 0 : -1; hereBtn.setAttribute("aria-hidden", String(!past)); }, { rootMargin: "-56px 0px 0px 0px" });
  eye.observe(h);
}
function leaveBar() { eye?.disconnect(); bar.classList.remove("past"); hereBtn.tabIndex = -1; hereBtn.setAttribute("aria-hidden", "true"); }
hereBtn.addEventListener("click", () => scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }));

function countUp(el, to) {
  if (calm || !to) { el.textContent = to; return; }
  const t0 = performance.now() + 250, ms = 1100 + Math.min(to, 30) * 40;
  const tick = (t) => {
    const x = Math.min(Math.max((t - t0) / ms, 0), 1);
    el.textContent = Math.round(to * (1 - Math.pow(1 - x, 4)));
    if (x < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* share */
let cardUrl = "";
async function openSheet() {
  const blob = await drawCard(page);
  cardUrl = URL.createObjectURL(blob);
  const name = `${page.ticker}-vaada.png`;
  sheet.innerHTML = `<img alt="${esc(document.title)}" src="${cardUrl}"><div class="acts"><a download="${esc(name)}" href="${cardUrl}">Download</a><button type="button" class="quiet" id="copy">Copy</button></div>`;
  sheet.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add("on")));
  document.getElementById("copy").addEventListener("click", async (e) => {
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); e.target.textContent = "Copied"; }
    catch { e.target.textContent = "Not copied"; }
    setTimeout(() => { e.target.textContent = "Copy"; }, 1400);
  });
}
function closeSheet() {
  if (sheet.hidden) return;
  sheet.classList.remove("on");
  setTimeout(() => { sheet.hidden = true; sheet.innerHTML = ""; URL.revokeObjectURL(cardUrl); }, calm ? 0 : 380);
}
shareBtn.addEventListener("click", openSheet);
sheet.addEventListener("click", (e) => { if (e.target === sheet) closeSheet(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

document.getElementById("home").addEventListener("click", (e) => { e.preventDefault(); go("/"); });
addEventListener("popstate", route);
const [all, index] = await Promise.all([getJson(`${BASE}/data/tickers.json${V}`), getJson(`${BASE}/data/index.json${V}`)]);
built = new Map(index.map((c) => [c.ticker, c]));
// a company read before it was listed here still needs a row
tickers = [...all, ...index.filter((c) => !all.some((t) => t[0] === c.ticker)).map((c) => [c.ticker, c.company])];
route();
