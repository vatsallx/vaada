// Reads one company's page on Screener and picks out the reported numbers. Plain web code, so the pipeline and the live lookup (worker/) share it.
export const UA = { "user-agent": "vaada/0.1" };
const SECTIONS = { quarters: "Quarterly results", "profit-loss": "Profit and loss", "balance-sheet": "Balance sheet", "cash-flow": "Cash flow", ratios: "Ratios", shareholding: "Shareholding" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/\s*\+$/, "").trim();

// when a page's latest quarter and latest year end
const latest = (html, id) => {
  const i = html.indexOf(`<section id="${id}"`);
  const keys = i < 0 ? [] : [...html.slice(i, html.indexOf("</section>", i)).matchAll(/data-date-key="([\d-]+)"/g)].map((m) => Date.parse(m[1]));
  return Math.max(0, ...keys);
};
const DAY = 864e5;

// Consolidated if it is current. A company that stops consolidating keeps its old page for years, so a stale one is compared with the standalone page and the newer wins.
export async function screenerPage(ticker, tails = ["consolidated/", ""]) {
  let best = null;
  for (const tail of tails) {
    const url = `https://www.screener.in/company/${encodeURIComponent(ticker)}/${tail}`;
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
    if (r.status === 429 || r.status === 403) throw Object.assign(new Error(`Screener said ${r.status}`), { status: r.status, after: Number(r.headers.get("retry-after")) || 0 });
    if (r.ok) {
      const html = await r.text();
      // a company with no subsidiaries may have an empty consolidated page
      if (/<section id="quarters"[\s\S]*?<tbody>\s*<tr/.test(html)) {
        const q = latest(html, "quarters"), y = latest(html, "profit-loss");
        if (!best || q + y > best.age) best = { html, url, basis: tail ? "consolidated" : "standalone", age: q + y };
        if (q > Date.now() - 250 * DAY && y > Date.now() - 450 * DAY) break;
      }
    }
    if (tail) await sleep(800);
  }
  if (!best) throw new Error(`no Screener page for ${ticker}`);
  return best;
}

function table(html, id) {
  const start = html.indexOf(`<section id="${id}"`);
  if (start < 0) return null;
  const sec = html.slice(start, html.indexOf("</section>", start));
  const t = sec.match(/<table[\s\S]*?<\/table>/)?.[0];
  if (!t) return null;
  const cells = (row) => [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => clean(m[1]));
  const trs = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => cells(m[1]));
  const periods = trs[0].slice(1);
  const rows = trs.slice(1).filter((r) => r[0] && r.length > 1 && !/^raw pdf$/i.test(r[0])).map((r) => ({ name: r[0].replace(/ Share of operating profit.*$/, ""), values: r.slice(1) }));
  return periods.length && rows.length ? { title: SECTIONS[id], periods, rows } : null;
}

// Screener marks standalone columns "(S)" on a consolidated page. If every column is, the company is simply standalone.
export function settle(f) {
  const own = Object.entries(f.tables).filter(([id]) => id !== "shareholding").map(([, t]) => t);
  const periods = own.flatMap((t) => t.periods).filter((p) => p !== "TTM");
  if (periods.length && periods.every((p) => p.endsWith("(S)"))) {
    f.basis = "standalone";
    for (const t of own) t.periods = t.periods.map((p) => p.replace(/ ?\(S\)$/, ""));
  }
  return f;
}

export function parseFinancials(ticker, { html, url, basis }) {
  const tables = {};
  for (const id of Object.keys(SECTIONS)) { const t = table(html, id); if (t) tables[id] = t; }
  return settle({ ticker, source: url, basis, unit: "Rs crore unless a row says otherwise", fetched: new Date().toISOString().slice(0, 10), tables });
}
