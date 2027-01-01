// Latest, Sectors, Find and Compare. Loaded only when one of them is opened; app.js lends it what the pages share.
export default function explore(kit) {
  const { app, go, esc, inr, moved, nice, read, tickers, built, BASE, V, unitSay, yearOf, nameOf, calm, chart, bindCharts } = kit;
  let all = null;
  const load = async () => (all ||= (await read(`${BASE}/data/all.json${V}`)).n || []);
  let whole = null; const industry = async () => (whole ||= (await read(`${BASE}/data/industry.json${V}`)).n || {});
  const views = new Map(), view = async (t) => { if (!views.has(t)) { const { n } = await read(`${BASE}/view/${encodeURIComponent(t)}.json${V}`); if (n) views.set(t, n); } return views.get(t); };
  const minus = (s) => String(s).replace(/^-/, "\u2212"), pct = (x) => `${minus(inr(x))}%`, plus = (x) => (Math.abs(x) < 0.05 ? "0.0%" : `${x > 0 ? "+" : "\u2212"}${Math.abs(x).toFixed(1)}%`), cr = (x) => `${x < 0 ? "\u2212" : ""}₹${inr(Math.round(Math.abs(x)))}`;
  const date = (d) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: new Date(`${d}T00:00:00`).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  const frame = (title, html) => { document.title = `${title}: Vaada`; app.innerHTML = `<section class="result co2 in ex"><h1 class="name">${esc(title)}</h1>${html}</section>`; return app.firstElementChild; };
  const seen = (root) => { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("seen"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -6% 0px" }); root.querySelectorAll(".ml, .hb").forEach((x) => io.observe(x)); };
  const brief = (n) => n.replace(/ (India|Industries|Company|Corporation|Technologies|Enterprises?|Laboratories|Pharmaceuticals?( Industries)?|Consultancy Services|Motor India|Insurance( Company| Corporation of India)?)$/i, "") || n; // for the end of a line
  const row = (to, a, b, c, i = 0) => `<li class="who" style="--i:${Math.min(i, 12)}"><button type="button" class="wrow" data-go="${esc(to)}"><span class="w1">${a}</span><span class="w2">${b}</span><span class="w3">${c}</span></button></li>`;
  const follow = (root) => root.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) { go(b.dataset.go); scrollTo(0, 0); } });
  const param = (k) => new URLSearchParams(location.search).get(k) || "";
  const put = (path, o) => { const q = Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/g, ",").replace(/%3A/g, ":")}`).join("&"); history.replaceState({}, "", `${BASE}${path}${q ? `?${q}` : ""}`); };

  // Two figures go side by side only when they count the same thing: same measure, same unit, same words.
  const NEVER = /^(market_share|cc_growth|contribution|x-clients)/, SAME = [[/^(total sales volume|cement sold)$/, "cement sold"], [/^(cement|installed) capacity$/, "capacity"], [/^us (drug |drugs |)(applications |)(waiting|pending|awaiting approval)$/, "us drug applications waiting"], [/^(homes and offices sold|value of homes sold|new bookings|value of property sold|home sales)$/, "property sold"], [/^crude and feedstock processed$/, "crude refined"], [/^coal plant load factor$/, "plant load factor"], [/^steel sold$/, "volume sold"], [/^(active .*|.*)investors( served)?$/, "investors"]];
  const like = (id, name, unit) => { if (NEVER.test(id)) return ""; let n = name.toLowerCase().trim(); for (const [a, b] of SAME) if (a.test(n)) n = b; return `${id}|${unit}|${n}`; };
  // what a company's own figure leaves in or out; words about timing are left off
  const tell = (n) => (!n || /Q\d|FY|\b20\d\d\b|quarter end|period end|annualised|year on year|year-on-year|yearly|last (12|twelve)|trailing|over (last|a)|share of (all |)(deposits|sales|average loans)|current and savings|^(whole |)group$|^consolidated$|^gross$|total contract|in-patients|after tax|basel|^hospitals$|risk-weighted/i.test(n) ? "" : n);
  const COL = { cap: ["Market value, ₹ crore", (x) => inr(Math.round(x))], pe: ["Price to earnings", inr], pb: ["Price to book", inr], roe: ["Return on equity", pct], roce: ["Return on capital", pct], margin: ["Operating margin", pct], grow3: ["Sales growth, 3 years", pct], sy: ["Sales in a year", plus], py: ["Profit in a year", plus], debt: ["Debt to equity", inr], yield: ["Dividend yield", pct], y1: ["Share price, 1 year", plus] };
  // a table whose headings sort it
  function table(box, rows, keys, by = keys[0], inc = false) {
    let key = by, down = true;
    const draw = () => {
      const has = (o) => Number.isFinite(o[key]), list = [...rows].sort((a, b) => has(b) - has(a) || (down ? b[key] - a[key] : a[key] - b[key]));
      box.innerHTML = `<div class="wide"><table class="riv"><thead><tr><th></th>${keys.map((k) => `<th aria-sort="${k === key ? (down ? "descending" : "ascending") : "none"}"><button type="button" data-k="${k}">${esc(inc ? COL[k][0].replace(/^Sales/, "Income") : COL[k][0])}</button></th>`).join("")}</tr></thead><tbody>${list.map((o) => `<tr data-t="${esc(o.t)}"><th><button type="button">${esc(o.n)}</button></th>${keys.map((k) => `<td${k === key ? ' class="by1"' : ""}>${Number.isFinite(o[k]) ? COL[k][1](o[k]) : ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    };
    box.onclick = (e) => { const h = e.target.closest("[data-k]"); if (h) { down = h.dataset.k === key ? !down : true; key = h.dataset.k; draw(); return; } const r = e.target.closest("tr[data-t]"); if (r) { go(`/${encodeURIComponent(r.dataset.t)}`); scrollTo(0, 0); } };
    draw();
  }

  /* latest results: newest first, one sentence each */
  async function latest() {
    const list = (await load()).filter((o) => o.filed).sort((a, b) => b.filed.localeCompare(a.filed) || b.cap - a.cap);
    const word = (now, was, ch) => (now < 0 ? (was < 0 ? "still a loss" : "a loss, from a profit") : was <= 0 ? "from a loss" : Number.isFinite(ch) ? `${ch < 0 ? "down" : "up"} ${Math.abs(ch).toFixed(Math.abs(ch) < 10 ? 1 : 0)}%` : "");
    const say = (o, i) => row(`/${encodeURIComponent(o.t)}`, esc(o.n), `${o.lend ? "Income" : "Sales"} ${cr(o.sales)} crore${Number.isFinite(o.sy) ? `, ${word(1, 1, o.sy)}` : ""}<br>${o.profit < 0 ? "Loss" : "Profit"} ${cr(Math.abs(o.profit))} crore${o.was === undefined ? "" : `, ${word(o.profit, o.was, o.py)}`}`, `${date(o.filed)}<br>${nice(o.q)}`, i);
    const root = frame("Latest results", `<ul class="whos rise"></ul><i class="end"></i>`), ul = root.querySelector("ul"); let n = 0;
    const more = () => { ul.insertAdjacentHTML("beforeend", list.slice(n, n + 24).map((o, i) => say(o, i)).join("")); n += 24; };
    more(); follow(root);
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting && n < list.length) { more(); io.unobserve(es[0].target); io.observe(es[0].target); } }, { rootMargin: "600px" }); io.observe(root.querySelector(".end"));
  }

  /* sectors: the list, then one sector side by side */
  async function sectors() {
    const rows = await load(), s = param("s"), by = new Map(); for (const o of rows) if (o.s) by.set(o.s, [...(by.get(o.s) || []), o]);
    if (!by.has(s)) {
      const list = [...by].filter(([, x]) => x.length > 1).map(([k, x]) => [k, x.sort((a, b) => b.cap - a.cap)]).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
      follow(frame("Sectors", `<ul class="whos rise">${list.map(([k, x], i) => row(`/sectors?s=${encodeURIComponent(k)}`, esc(k), esc(x.slice(0, 3).map((o) => o.n).join(", ")), String(x.length), i)).join("")}</ul>`)); return;
    }
    const own = by.get(s).sort((a, b) => b.cap - a.cap), lend = own.filter((o) => o.lend).length > own.length / 2, now = Math.max(...own.map((o) => yearOf(o.q || "Q1FY20")));
    // the same measure, in the same unit, from four companies or more, no older than half a year
    const same = new Map(); for (const o of own) for (const m of o.m) { if (m[3].length !== 6 || now - yearOf(m[3]) > 2) continue; const k = like(m[0], m[1], m[2]); if (!k || (o.t === "GRASIM" && s === "Cement") || (m[0] === "customers" && s === "Markets and wealth")) continue; if (!same.has(k)) same.set(k, []); if (!same.get(k).some((x) => x.o === o)) same.get(k).push({ o, m }); }
    const bars = [...same.values()].filter((x) => x.length >= 4 && !x.some((z) => z.m[4] < 0)).sort((a, b) => b.length - a.length).slice(0, 8).map((x) => { const names = x.map((z) => z.m[1]), name = [...names].sort((a, b) => names.filter((n) => n === b).length - names.filter((n) => n === a).length || a.length - b.length)[0], hi = Math.max(...x.map((z) => z.m[4])); return `<article class="hb"><h3>${esc(name)}</h3><ul>${x.sort((a, b) => b.m[4] - a.m[4]).slice(0, 12).map((z, i) => `<li data-go="/${encodeURIComponent(z.o.t)}" style="--w:${(z.m[4] / (hi || 1)).toFixed(4)};--i:${i}"><button type="button">${esc(z.o.n)}${tell(z.m[5]) ? `<small>${esc(tell(z.m[5]))}</small>` : ""}</button><i></i><b>${unitSay(z.m[4], z.m[2])}</b></li>`).join("")}</ul></article>`; });
    // totals for the whole industry, from the body that publishes them
    const year = (p) => `${p.slice(0, 4) - 1}${p.slice(4)}`, totals = ((await industry())[s] || []).map((c) => { const was = new Map(c.points.map((p) => [p[0], p[1]])); return chart({ name: c.name, unit: c.unit, draw: c.draw, points: c.points.map(([period, value, url, change]) => ({ period, value, url, label: c.label, side: change !== undefined ? `${plus(change)} in a year` : c.flow || !was.get(year(period)) ? "" : `${plus((value / was.get(year(period)) - 1) * 100)} in a year` })) }); });
    if (param("s") !== s) return; // moved on while this loaded
    const root = frame(s, `<div class="tab"></div><p class="next"><button type="button" data-go="/compare?c=${own.slice(0, 4).map((o) => encodeURIComponent(o.t)).join(",")}">Compare the largest</button></p>${totals.length ? `<section class="part industry"><h2>The whole industry</h2><div class="two">${totals.join("")}</div></section>` : ""}${bars.length ? `<section class="part"><h2>Side by side</h2><div class="two">${bars.join("")}</div></section>` : ""}`);
    table(root.querySelector(".tab"), own, lend ? ["cap", "sy", "py", "roe", "pb", "y1"] : ["cap", "sy", "py", "margin", "roce", "pe", "y1"], "cap", lend); follow(root); seen(root); const w = root.querySelector(".industry"); if (w) bindCharts(w);
  }

  /* find: a few plain conditions, and the companies that meet them */
  async function find() {
    const rows = await load(), F = ["roce", "roe", "grow3", "sy", "py", "margin", "pe", "pb", "debt", "yield", "y1", "cap"], UNIT = { cap: "₹ crore", pe: "", pb: "", debt: "" }, START = { roce: 20, roe: 15, grow3: 15, sy: 15, py: 15, margin: 20, pe: 30, pb: 5, debt: 0.5, yield: 2, y1: 0, cap: 50000 }, LOW = new Set(["pe", "pb", "debt"]);
    const label = (k) => COL[k][0].replace(/, ₹ crore$/, ""), all2 = [...new Set(rows.map((o) => o.s).filter(Boolean))].sort();
    let sector = all2.includes(param("s")) ? param("s") : "", set = param("f").split(",").map((x) => x.split(":")).filter(([k, d, v]) => F.includes(k) && /^(min|max)$/.test(d) && Number.isFinite(+v)).map(([k, d, v]) => [k, d, +v]);
    if (!set.length && !sector) set = [["roce", "min", 20], ["grow3", "min", 15]];
    const root = frame("Find companies", `<div class="conds"></div><h2 class="count" aria-live="polite"></h2><div class="tab"></div>`), box = root.querySelector(".conds"), pick = (name, list, on) => `<span class="pick"><select aria-label="${name}">${list.map(([v, w]) => `<option value="${esc(v)}"${v === on ? " selected" : ""}>${esc(w)}</option>`).join("")}</select></span>`;
    const size = () => box.querySelectorAll("select").forEach((s) => { const p = s.parentElement; p.dataset.say = s.selectedOptions[0].textContent; }); // the box is as wide as the word in it
    const draw = () => {
      box.innerHTML = `<div class="cond">${pick("Sector", [["", "Every sector"], ...all2.map((s) => [s, s])], sector).replace("<select", '<select data-s="1"')}</div>${set.map(([k, d, v], i) => `<div class="cond" data-i="${i}">${pick("Measure", F.filter((f) => f === k || !set.some((x) => x[0] === f)).map((f) => [f, label(f)]), k).replace("<select", '<select data-m="1"')}${pick("At least or at most", [["min", "at least"], ["max", "at most"]], d).replace("<select", '<select data-d="1"')}<input type="text" inputmode="decimal" aria-label="Value" value="${v}" size="${Math.max(String(v).length, 2)}">${UNIT[k] ?? "%" ? `<small>${UNIT[k] ?? "%"}</small>` : ""}<button type="button" class="off" aria-label="Remove">\u00d7</button></div>`).join("")}${set.length < 5 ? `<button type="button" class="add">Add</button>` : ""}`; size(); show();
    };
    const show = () => {
      const hit = rows.filter((o) => (!sector || o.s === sector) && set.every(([k, d, v]) => Number.isFinite(o[k]) && (k !== "pe" || o[k] > 0) && (d === "min" ? o[k] >= v : o[k] <= v)));
      root.querySelector(".count").textContent = hit.length === 1 ? "1 company" : hit.length ? `${hit.length} companies` : "None";
      const keys = [...new Set([...set.map((x) => x[0]), "cap"])]; if (hit.length) table(root.querySelector(".tab"), hit, keys, "cap"); else root.querySelector(".tab").innerHTML = "";
      put("/find", { s: sector, f: set.map((x) => x.join(":")).join(",") });
    };
    box.addEventListener("change", (e) => { const s = e.target; if (s.tagName !== "SELECT") return; if (s.dataset.s) { sector = s.value; size(); show(); return; } const i = +s.closest(".cond").dataset.i; if (s.dataset.m) { set[i] = [s.value, LOW.has(s.value) ? "max" : "min", START[s.value]]; draw(); } else { set[i][1] = s.value; size(); show(); } });
    box.addEventListener("input", (e) => { const n = e.target; if (n.tagName !== "INPUT") return; n.size = Math.max(n.value.length, 2); const v = parseFloat(n.value.replace(/,/g, "").replace("\u2212", "-")); if (Number.isFinite(v)) { set[+n.closest(".cond").dataset.i][2] = v; show(); } });
    box.addEventListener("click", (e) => { if (e.target.closest(".off")) { set.splice(+e.target.closest(".cond").dataset.i, 1); draw(); } else if (e.target.closest(".add")) { const k = F.find((f) => !set.some((x) => x[0] === f)); set.push([k, LOW.has(k) ? "max" : "min", START[k]]); draw(); } });
    draw();
  }

  /* compare: up to four companies, a line each */
  const INK = ["#257de0", "#f47230", "#00b894", "#f2a600"];
  const held = []; // what each drawn chart holds
  function lines({ name, unit, xs, xname, series, foot = "" }) {
    const W = 600, H = 190, vs = series.flatMap((s) => s.ys.filter((y) => y !== null)), lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
    const x = (i) => (i / Math.max(xs.length - 1, 1)) * W, y = (v) => (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * H, id = held.push({ xs, xname, unit, series, y: (v) => (y(v) / H) * 100 }) - 1;
    const d = (ys) => { let p = "", up = false; ys.forEach((v, i) => { if (v === null) { up = false; return; } if (!up && ys[i + 1] == null) return; p += `${up ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; up = true; }); return p; };
    return `<article class="ml" data-l="${id}"><h3>${esc(name)}</h3><p class="per"></p><div class="mplot"><div class="area"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>` : ""}${series.map((s) => `<path pathLength="1" style="stroke:${s.ink}" d="${d(s.ys)}"/>`).join("")}</svg><i class="hair" hidden></i>${series.map((s) => `<i class="pt" style="background:${s.ink}"></i>`).join("")}</div><ul class="tags">${series.map((s) => `<li><i style="background:${s.ink}"></i><span>${esc(s.short)}</span><b></b></li>`).join("")}</ul></div><p class="ends"><span>${esc(xname(xs[0]))}</span><span>${esc(xname(xs.at(-1)))}</span></p>${foot ? `<p class="caveat">${esc(foot)}</p>` : ""}</article>`;
  }
  function bindLines(root) {
    root.querySelectorAll(".ml").forEach((art) => {
      const c = held[+art.dataset.l], area = art.querySelector(".area"), hair = art.querySelector(".hair"), pts = [...art.querySelectorAll(".pt")], tags = [...art.querySelectorAll(".tags li")], n = c.xs.length, far = c.unit.length > 2; // a long unit is said once, above
      const show = (i, on) => {
        art.querySelector(".per").textContent = `${c.xname(c.xs[i])}${far ? `, ${c.unit}` : ""}`; hair.hidden = !on; hair.style.left = `${(i / Math.max(n - 1, 1)) * 100}%`;
        const at = c.series.map((s, k) => { let j = i; if (!on) while (j > 0 && s.ys[j] === null) j--; return { k, j, v: s.ys[j] }; }); // at rest, each line's own last value
        at.forEach(({ k, j, v }) => { pts[k].hidden = v === null; tags[k].classList.toggle("none", v === null); tags[k].querySelector("b").innerHTML = v === null ? "" : far ? minus(inr(v)) : unitSay(v, c.unit); if (v !== null) { pts[k].style.left = `${(j / Math.max(n - 1, 1)) * 100}%`; pts[k].style.top = `${c.y(v)}%`; } });
        // names sit beside their lines, pushed apart where lines meet
        const box = area.clientHeight || 190, h = 38, order = at.filter((a) => a.v !== null).map((a) => ({ k: a.k, top: (c.y(a.v) / 100) * box - h / 2 })).sort((a, b) => a.top - b.top);
        order.forEach((o, z) => { o.top = Math.max(o.top, z ? order[z - 1].top + h : -6); }); for (let z = order.length - 1, lim = box + 6 - h; z >= 0; z--) { order[z].top = Math.min(order[z].top, lim); lim = order[z].top - h; }
        order.forEach((o) => { tags[o.k].style.transform = `translateY(${o.top.toFixed(1)}px)`; });
      };
      const at = (e) => { const r = area.getBoundingClientRect(); return Math.round(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * (n - 1)); };
      area.addEventListener("pointermove", (e) => show(at(e), true)); area.addEventListener("pointerdown", (e) => show(at(e), true)); area.addEventListener("pointerleave", () => show(n - 1, false)); show(n - 1, false);
    });
  }
  async function compare() {
    const rows = await load(), know = new Map(rows.map((o) => [o.t, o])), turn = (compare.turn = (compare.turn || 0) + 1);
    let set = [...new Set(param("c").toUpperCase().split(","))].filter((t) => know.has(t)).slice(0, 4);
    const root = frame("Compare", `<div class="chips"></div><ul class="suggest" hidden></ul><div class="body"></div>`), chips = root.querySelector(".chips"), list = root.querySelector(".suggest"), body = root.querySelector(".body"); let inks = new Map(), on = 0, shown = [];
    const ink = (t) => { if (!inks.has(t)) inks.set(t, INK.find((c) => ![...inks.values()].includes(c))); return inks.get(t); };
    const top = () => { chips.innerHTML = `${set.map((t) => `<span class="chip"><i style="background:${ink(t)}"></i><button type="button" data-go="/${encodeURIComponent(t)}">${esc(know.get(t).n)}</button><button type="button" class="off" data-off="${esc(t)}" aria-label="Remove ${esc(know.get(t).n)}">\u00d7</button></span>`).join("")}${set.length < 4 ? `<input aria-label="Add a company" placeholder="Add a company" spellcheck="false" autocomplete="off">` : ""}`; };
    const offer = () => { const q = chips.querySelector("input"), w = q?.value.trim().toUpperCase() || ""; shown = w ? rows.filter((o) => !set.includes(o.t)).map((o) => [o.t.startsWith(w) ? 0 : o.n.toUpperCase().startsWith(w) ? 1 : o.n.toUpperCase().includes(` ${w}`) ? 2 : o.n.toUpperCase().includes(w) || o.t.includes(w) ? 3 : 9, o]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0] || b[1].cap - a[1].cap).slice(0, 5).map((x) => x[1]) : []; on = Math.min(on, Math.max(shown.length - 1, 0)); list.hidden = !shown.length; list.innerHTML = shown.map((o, i) => `<li class="${i === on ? "on" : ""}" style="--i:0"><button type="button" data-add="${esc(o.t)}"><b>${esc(o.t)}</b><span>${esc(o.n)}</span></button></li>`).join(""); };
    const change = (next) => { for (const t of set) if (!next.includes(t)) inks.delete(t); set = next; put("/compare", { c: set.join(",") }); top(); offer(); draw(); };
    const draw = async () => {
      if (set.length < 2) { body.innerHTML = ""; chips.querySelector("input")?.focus({ preventScroll: true }); return; }
      const want = set.join(), vs = await Promise.all(set.map(view)); if (compare.turn !== turn || want !== set.join() || !root.isConnected) return;
      held.length = 0; const S = set.map((t, k) => ({ t, v: vs[k], ink: ink(t), short: brief(know.get(t).n) })).filter((s) => s.v), out = [];
      // the share price, every line starting at 100 on the first day they all traded
      const from = S.map((s) => s.v.prices[0][0]).sort().at(-1), days = [...new Set(S.flatMap((s) => s.v.prices.map((p) => p[0])))].filter((d) => d >= from).sort();
      const at = S.map((s) => { const m = new Map(s.v.prices.map((p) => [p[0], p[1]])); let last = null; const ys = days.map((d) => (last = m.get(d) ?? last)), base = ys.find((y) => y !== null); return { ...s, ys: ys.map((y) => (y === null ? null : +((y / base) * 100).toFixed(1))) }; });
      if (days.length > 12) out.push(lines({ name: "₹100 put in shares became", unit: "₹", xs: days, xname: (d) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }), series: at }));
      const quarter = (name, unit, get, foot = "") => { const maps = S.map((s) => new Map(get(s.v).filter(([p, x]) => p.length === 6 && Number.isFinite(x)).map(([p, x]) => [yearOf(p), x]))), have = maps.filter((m) => m.size > 1); if (have.length < 2) return ""; const ks = have.flatMap((m) => [...m.keys()]), a = Math.max(Math.min(...ks), Math.max(...ks) - 11), xs = Array.from({ length: Math.max(...ks) - a + 1 }, (_, i) => a + i); return lines({ name, unit, foot, xs, xname: (n) => nice(nameOf(n, 6)), series: S.map((s, k) => ({ ...s, ys: xs.map((n) => maps[k].get(n) ?? null) })).filter((s) => s.ys.some((y) => y !== null)) }); };
      const inc = vs.every((v) => v?.lender || v?.sector === "Insurance") ? "Income" : "Sales";
      out.push(quarter(`${inc} against a year earlier`, "%", (v) => { const m = new Map(v.quarters.map((q) => [yearOf(q.period), q.sales])); return v.quarters.map((q) => { const was = m.get(yearOf(q.period) - 4); return [q.period, was > 0 && q.sales !== null ? +((q.sales / was - 1) * 100).toFixed(1) : NaN]; }); }));
      out.push(quarter(`Profit kept from each ₹100 of ${inc.toLowerCase()}`, "₹", (v) => v.quarters.map((q) => [q.period, q.sales > 0 && q.profit !== null ? +((q.profit / q.sales) * 100).toFixed(1) : NaN])));
      const same = new Map(); S.forEach((s) => s.v.measures.forEach((m) => { const k = like(m.id, m.name, m.unit); if (!k) return; if (!same.has(k)) same.set(k, []); if (!same.get(k).some((x) => x.s === s)) same.get(k).push({ s, m }); }));
      for (const x of [...same.values()].filter((z) => z.length > 1).sort((a, b) => b.length - a.length).slice(0, 7)) out.push(quarter([...x].map((z) => z.m.name).sort((a, b) => a.length - b.length)[0], x[0].m.unit, (v) => x.find((z) => z.s.v === v)?.m.points.map((p) => [p.period, p.value]) || [], x.map((z) => [z.s.short, tell(z.m.note)]).filter((z) => z[1]).map(([a, b]) => `${a}: ${b[0].toLowerCase() + b.slice(1)}`.replace(/: (india|us|ultratech|royal|volvo|pfc|jio|aster|novelis)\b/i, (w) => `: ${w[2].toUpperCase()}${w.slice(3)}`)).join(". ")));
      const K = ["cap", "pe", "pb", "roe", "roce", "margin", "grow3", "debt", "yield"].filter((k) => set.filter((t) => Number.isFinite(know.get(t)[k])).length > 1);
      body.innerHTML = `<div class="two">${out.filter(Boolean).join("")}</div><section class="part"><h2>Today</h2><div class="wide"><table class="riv vs"><thead><tr><th></th>${set.map((t) => `<th>${esc(know.get(t).n)}</th>`).join("")}</tr></thead><tbody>${K.map((k) => `<tr><th>${esc(COL[k][0])}</th>${set.map((t) => `<td>${Number.isFinite(know.get(t)[k]) ? COL[k][1](know.get(t)[k]) : ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
      bindLines(body); seen(body);
    };
    root.addEventListener("input", () => { on = 0; offer(); });
    root.addEventListener("keydown", (e) => { if (e.target.tagName !== "INPUT") return; if (e.key === "Enter" && shown[on]) { change([...set, shown[on].t]); chips.querySelector("input")?.focus({ preventScroll: true }); } else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); on = (on + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % (shown.length || 1); [...list.children].forEach((li, i) => li.classList.toggle("on", i === on)); } else if (e.key === "Backspace" && !e.target.value && set.length) { change(set.slice(0, -1)); chips.querySelector("input")?.focus(); } });
    root.addEventListener("click", (e) => { const a = e.target.closest("[data-add]"), o = e.target.closest("[data-off]"); if (a) { change([...set, a.dataset.add]); chips.querySelector("input")?.focus({ preventScroll: true }); } else if (o) change(set.filter((t) => t !== o.dataset.off)); });
    follow(root); top(); draw();
  }
  return { latest, sectors, find, compare };
}
