import { drawCard } from "./card.js";

// the folder the site is served from: "" at a root, "/vaada" on GitHub Pages
const BASE = new URL(".", import.meta.url).pathname.slice(0, -1);

const app = document.getElementById("app");
const shareBtn = document.getElementById("share");
const sheet = document.getElementById("sheet");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const PUBLIC = "public" in document.documentElement.dataset; // the hosted copy: no server behind it to read a new company
const LIVE = document.documentElement.dataset.live || ""; // address of the live lookup (worker/), once it is switched on
const WORD = { kept: "Kept", missed: "Missed", dropped: "Dropped", pending: "Pending" };
const ORDER = ["kept", "missed", "dropped", "pending"];

let tickers = [];        // every listed company: [symbol, name], and its BSE code when it is only on BSE
let built = new Set();   // the ones whose page already exists
let page = null;
let poll = 0;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const day = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const month = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" });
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
  if (location.pathname !== BASE + path) history[replace ? "replaceState" : "pushState"]({}, "", BASE + path);
  route();
}

async function route() {
  closeSheet();
  clearTimeout(poll);
  const ticker = decodeURIComponent(location.pathname.slice(BASE.length + 1)).toUpperCase();
  if (!ticker) { page = null; swap(home); return; }
  const hit = tickers.find((c) => c[0] === ticker) || tickers.find((c) => c[2] === ticker);
  if (!hit) { go("/", true); return; }
  if (hit[0] !== ticker) { go(`/${encodeURIComponent(hit[0])}`, true); return; }
  if (built.has(ticker)) { await show(ticker); return; }
  page = null;
  if (!PUBLIC) {
    // being read right now: show where it has got to
    const st = await getJson(`/api/status/${encodeURIComponent(ticker)}`).catch(() => ({}));
    if (st.state === "building") { swap(() => wait(hit)); return; }
  }
  swap(() => unread(hit));
}

async function show(ticker) {
  page = await getJson(`${BASE}/data/${encodeURIComponent(ticker)}.json`);
  swap(result);
}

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
    if (!t) return tickers.filter((c) => built.has(c[0])).slice(0, 6);
    const rank = (c) => {
      const name = c[1].toUpperCase();
      if (c[0] === t || c[2] === t) return 0; // c[2]: BSE code
      if (c[0].startsWith(t)) return 1;
      if (name.startsWith(t)) return 2;
      if (name.includes(" " + t)) return 3;
      return name.includes(t) || c[0].includes(t) ? 4 : 9;
    };
    return tickers.map((c) => [rank(c), c]).filter((x) => x[0] < 9).sort((a, b) => (PUBLIC ? built.has(b[1][0]) - built.has(a[1][0]) : 0) || a[0] - b[0] || built.has(b[1][0]) - built.has(a[1][0]) || a[1][0].length - b[1][0].length).slice(0, 6).map((x) => x[1]);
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
    if (s.state === "ready") { fill.style.setProperty("--p", 1); built.add(ticker); setTimeout(() => show(ticker), calm ? 0 : 700); return; }
    paint(s);
    if (s.state !== "failed") poll = setTimeout(tick, 2500);
  };
  getJson(`${BASE}/api/build/${encodeURIComponent(ticker)}`, { method: "POST" }).then((s) => {
    if (s.state === "ready") { built.add(ticker); show(ticker); return; }
    paint(s);
    if (s.state !== "failed") poll = setTimeout(tick, 2500);
  }).catch(() => say("Could not finish", 0, true));
  paint({});
}

/* the reported numbers, newest eight periods of each table */
const latest = (el) => el.querySelectorAll(".scroll").forEach((x) => { x.scrollLeft = x.scrollWidth; }); // where a table is wider than the screen, open on the newest period
function numbersHtml(n, hidden) {
  const KEEP = 8;
  const tables = n.tables.map((t) => {
    const from = Math.max(t.periods.length - KEEP, 0);
    return `<section class="tbl"><h3>${esc(t.title)}</h3><div class="scroll"><table><thead><tr><th></th>${t.periods.slice(from).map((p) => `<th>${esc(p)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr><th>${esc(plain(r.name))}</th>${r.values.slice(from).map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
  }).join("");
  return `<div class="numbers" id="numbers"${hidden ? " hidden" : ""}>${tables}<p class="by"><a href="${esc(n.source)}" target="_blank" rel="noopener">${n.basis === "consolidated" ? "Consolidated" : "Standalone"}, Rs crore</a></p></div>`;
}

/* a company's numbers: the saved copy at once if there is one, then today's from Screener. show() may be called twice. */
async function loadNumbers(ticker, show) {
  const t = encodeURIComponent(ticker);
  const read = (url, ms) => fetch(url, { signal: AbortSignal.timeout(ms) }).then(async (r) => (r.ok ? { n: await r.json() } : { none: r.status === 404 })).catch(() => ({}));
  if (!PUBLIC) { show(await read(`/api/numbers/${t}`, 30000)); return; }
  const live = LIVE ? read(`${LIVE}/${t}`, 15000) : Promise.resolve({ none: true });
  const saved = await read(`${BASE}/numbers/${t}.json`, 8000);
  if (saved.n) show(saved);
  const now = await live;
  if (now.n ? JSON.stringify(now.n.tables) !== JSON.stringify(saved.n?.tables) : !saved.n) show(now);
}

// the shape of the page while its numbers are on the way
const GHOST = `<div class="ghost" aria-hidden="true"><i class="h"></i>${Array.from({ length: 9 }, (_, r) => `<div style="--i:${r}"><i style="--w:${[64, 118, 82, 126, 58, 104, 70, 96, 112][r]}px"></i>${"<i></i>".repeat(6)}</div>`).join("")}</div>`;

/* a company whose calls have not been read: its numbers, and the way to read the calls */
function unread(hit) {
  const [ticker, company] = hit;
  document.title = `${company}: Vaada`;
  shareBtn.hidden = true;
  app.innerHTML = `<section class="result unread">
    <p class="co"><span class="tk">${esc(ticker)}</span>${esc(company)}</p>
    <div class="under">
      <div class="views" role="tablist"><button type="button" role="tab" data-v="numbers" aria-selected="true">Numbers</button><button type="button" role="tab" data-v="ask" aria-selected="false">Promises</button></div>
    </div>
    <div class="numbers" id="numbers" aria-busy="true">${GHOST}</div>
    <div class="ask" id="ask" hidden><h1 class="step">Calls not read yet</h1>${PUBLIC ? "" : `<button type="button" class="go" id="read">Connect Claude</button>`}</div>
  </section>`;
  scrollTo(0, 0);
  const root = app.firstElementChild;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("in")));
  const panels = { numbers: root.querySelector(".numbers"), ask: root.querySelector(".ask") };
  const load = () => loadNumbers(ticker, ({ n, none }) => {
    const box = panels.numbers;
    if (!box.isConnected) return; // the visitor has moved on
    const settle = () => {
      if (n) {
        const made = document.createElement("template");
        made.innerHTML = numbersHtml(n, false);
        box.innerHTML = made.content.firstElementChild.innerHTML;
        latest(box);
      } else {
        box.innerHTML = none ? `<h1 class="step">No numbers on record</h1>` : `<h1 class="step">Could not reach the numbers</h1><button type="button" class="go">Try again</button>`;
        box.querySelector(".go")?.addEventListener("click", () => { box.innerHTML = GHOST; box.setAttribute("aria-busy", "true"); load(); });
      }
      box.removeAttribute("aria-busy");
    };
    if (calm || !box.hasAttribute("aria-busy")) { settle(); return; }
    box.classList.add("turning");
    setTimeout(() => { settle(); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.remove("turning"))); }, 220);
  });
  load();
  let view = "numbers";
  root.querySelector(".views").addEventListener("click", (e) => {
    const to = e.target.closest("button")?.dataset.v;
    if (!to || to === view) return;
    const from = view; view = to;
    root.querySelectorAll(".views button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === to)));
    panels[from].classList.add("leaving");
    setTimeout(() => {
      panels[from].hidden = true; panels[from].classList.remove("leaving");
      panels[to].hidden = false; panels[to].classList.add("arriving"); if (to === "numbers") latest(panels[to]);
      requestAnimationFrame(() => requestAnimationFrame(() => panels[to].classList.remove("arriving")));
    }, calm ? 0 : 220);
  });
  document.getElementById("read")?.addEventListener("click", () => swap(() => wait(hit)));
}

/* result */
function result() {
  const d = page;
  document.title = d.due ? `${d.company}: ${d.counts.kept} of ${d.due} kept` : `${d.company}: ${d.counts.pending} pending`;
  const callsAfter = (iso) => d.callDates.filter((x) => x > iso).length;
  const src = (e) => `<p class="by">${esc([e.speaker, e.role].filter(Boolean).join(", "))}<br><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.quarter)} call, ${day(e.date)}</a></p>`;
  const proof = (e) => e.table
    ? `<div class="ev num"><p class="fig">${esc(e.value)}</p><p class="by">${esc(plain(e.row))}, ${esc(e.period)}<br><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.table)}</a></p></div>`
    : `<div class="ev"><blockquote>${esc(e.quote)}</blockquote>${src(e)}</div>`;

  const did = (p) => {
    if (p.status === "pending") return `<p class="fact">${p.deadline ? `Due ${esc(p.deadline)}` : "Not due yet"}</p>`;
    if (p.status === "dropped") { const n = callsAfter(p.said.date); return `<p class="fact">Not mentioned in ${n} later call${n === 1 ? "" : "s"}</p>`; }
    return `<p class="fact">${esc(p.outcome)}</p>` + p.did.map(proof).join("");
  };

  // what has been settled comes first, what is still open after it; each newest first
  const settled = d.promises.filter((p) => p.status !== "pending"), open = d.promises.filter((p) => p.status === "pending");
  let last = "";
  const rows = [...settled, ...open].map((p, i, all) => {
    const turn = i > 0 && i === settled.length, end = i === all.length - 1 || i === settled.length - 1;
    const m = month(p.said.date);
    const label = m === last && !turn ? "" : m; last = m;
    return `<li class="p ${p.status}${turn ? " turn" : ""}${end ? " last" : ""}" data-s="${p.status}"><div>
      <button class="row" type="button" aria-expanded="false"><time>${label}</time><span class="dot"></span><span class="claim">${esc(p.claim)}</span><span class="st">${WORD[p.status]}</span></button>
      <div class="more"><div><div class="pair">
        <div class="said"><h3>Said</h3><blockquote class="fact">${esc(p.said.quote)}</blockquote>${src(p.said)}</div>
        <div class="did"><h3>Did</h3>${did(p)}</div>
      </div></div></div>
    </div></li>`;
  }).join("");

  const numbers = d.numbers ? numbersHtml(d.numbers, true) : "";

  const live = ORDER.filter((s) => d.counts[s]);
  app.innerHTML = `<section class="result">
    <p class="co"><span class="tk">${esc(d.ticker)}</span>${esc(d.company)}</p>
    <p class="span">${d.callCount} earnings calls, ${month(d.callDates[0])} to ${month(d.callDates.at(-1))}</p>
    <h1 class="score${String(d.counts.kept).length + String(d.due).length > 3 ? " long" : ""}"><span id="n">0</span>${d.due ? `<span class="of"> of </span>${d.due}<span class="word"> kept</span>` : `<span class="word"> pending</span>`}</h1>
    <div class="meter">${live.map((s, i) => `<i class="${s}" style="--n:${d.counts[s]};--i:${i}"></i>`).join("")}</div>
    <div class="under">
      <div class="tally">${live.map((s) => `<button type="button" data-f="${s}" aria-pressed="false"><b>${d.counts[s]}</b>${s}</button>`).join("")}</div>
      ${d.numbers ? `<div class="views" role="tablist"><button type="button" role="tab" data-v="line" aria-selected="true">Promises</button><button type="button" role="tab" data-v="numbers" aria-selected="false">Numbers</button></div>` : ""}
    </div>
    <ol class="line" id="line">${rows}</ol>
    ${numbers}
  </section>`;
  shareBtn.hidden = false;
  scrollTo(0, 0);

  const root = app.firstElementChild;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("in")));
  countUp(document.getElementById("n"), d.due ? d.counts.kept : d.counts.pending); // nothing due yet: the headline is what is still open

  // rows arrive as they come into view, a few at a time
  const line = root.querySelector(".line");
  let batch = 0, timer = 0;
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) {
      e.target.querySelector(".row").style.setProperty("--d", `${batch++ * 55}ms`);
      e.target.classList.add("seen");
      seen.unobserve(e.target);
    }
    clearTimeout(timer); timer = setTimeout(() => { batch = 0; }, 120);
  }, { rootMargin: "0px 0px -6% 0px" });
  setTimeout(() => line.querySelectorAll(".p").forEach((li) => seen.observe(li)), calm ? 0 : 700);

  line.addEventListener("click", (e) => {
    const row = e.target.closest(".row");
    if (!row) return;
    const li = row.closest(".p");
    const was = li.classList.contains("open");
    line.querySelectorAll(".p.open").forEach((x) => { x.classList.remove("open"); x.querySelector(".row").setAttribute("aria-expanded", "false"); });
    if (!was) { li.classList.add("open"); row.setAttribute("aria-expanded", "true"); row.style.setProperty("--d", "0ms"); }
    line.classList.toggle("has-open", !was);
  });

  // promises or numbers: one leaves, then the other arrives
  const panels = { line, numbers: root.querySelector(".numbers") };
  let view = "line";
  const turn = (to) => {
    if (to === view || !panels[to]) return;
    const from = view; view = to;
    root.querySelectorAll(".views button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === to)));
    panels[from].classList.add("leaving");
    setTimeout(() => {
      panels[from].hidden = true; panels[from].classList.remove("leaving");
      panels[to].hidden = false; panels[to].classList.add("arriving"); if (to === "numbers") latest(panels[to]);
      requestAnimationFrame(() => requestAnimationFrame(() => panels[to].classList.remove("arriving")));
    }, calm ? 0 : 220);
  };
  root.querySelector(".views")?.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) turn(b.dataset.v); });

  root.querySelector(".tally").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    turn("line");
    const f = b.getAttribute("aria-pressed") === "true" ? "" : b.dataset.f;
    root.querySelectorAll(".tally button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.f === f)));
    const kept = [...line.querySelectorAll(".p")].filter((li) => {
      const gone = Boolean(f) && li.dataset.s !== f;
      li.classList.toggle("gone", gone);
      li.classList.remove("last");
      if (gone) li.classList.remove("open"); else li.classList.add("seen");
      return !gone;
    });
    kept.at(-1)?.classList.add("last");
    if (!f) line.querySelector(".turn")?.previousElementSibling.classList.add("last");
    line.classList.toggle("only", Boolean(f));
    line.classList.toggle("has-open", Boolean(line.querySelector(".p.open")));
  });
}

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
const [all, index] = await Promise.all([getJson(`${BASE}/data/tickers.json`), getJson(`${BASE}/data/index.json`)]);
built = new Set(index.map((c) => c.ticker));
// a company read before it was listed here still needs a row
tickers = [...all, ...index.filter((c) => !all.some((t) => t[0] === c.ticker)).map((c) => [c.ticker, c.company])];
route();
