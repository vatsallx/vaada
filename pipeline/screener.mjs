// Reads one company's page on Screener and picks out the reported numbers. Plain web code, so the pipeline and the live lookup (worker/) share it.
export const UA = { "user-agent": "vaada/0.1" };
const SECTIONS = { quarters: "Quarterly results", "profit-loss": "Profit and loss", "balance-sheet": "Balance sheet", "cash-flow": "Cash flow", ratios: "Ratios", shareholding: "Shareholding" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/\s*\+$/, "").trim();

export async function screenerPage(ticker) {
  for (const tail of ["consolidated/", ""]) {
    const url = `https://www.screener.in/company/${encodeURIComponent(ticker)}/${tail}`;
    const r = await fetch(url, { headers: UA });
    if (r.status === 429 || r.status === 403) throw Object.assign(new Error(`Screener said ${r.status}`), { status: r.status, after: Number(r.headers.get("retry-after")) || 0 });
    if (r.ok) {
      const html = await r.text();
      // a company with no subsidiaries has an empty consolidated page
      if (/<section id="quarters"[\s\S]*?<tbody>\s*<tr/.test(html)) return { html, url, basis: tail ? "consolidated" : "standalone" };
    }
    await sleep(800);
  }
  throw new Error(`no Screener page for ${ticker}`);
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

export function parseFinancials(ticker, { html, url, basis }) {
  const tables = {};
  for (const id of Object.keys(SECTIONS)) { const t = table(html, id); if (t) tables[id] = t; }
  return { ticker, source: url, basis, unit: "Rs crore unless a row says otherwise", fetched: new Date().toISOString().slice(0, 10), tables };
}
