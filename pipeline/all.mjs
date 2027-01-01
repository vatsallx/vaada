// One line per company with a page, for Latest, Sectors, Find and Compare: docs/data/all.json, made only from docs/view/ so it can also run on GitHub.
import { readFileSync, writeFileSync } from "node:fs";
export function writeAll(OUT) {
  const read = (p) => JSON.parse(readFileSync(new URL(p, OUT), "utf8")), order = (p) => +p.slice(4) * 4 + +p[1];
  const KEY = { "Market value": "cap", "Price to earnings": "pe", "Price to book": "pb", "Return on equity": "roe", "Return on capital": "roce", "Operating margin": "margin", "Debt to equity": "debt", "Sales growth, 3 years": "grow3", "Dividend yield": "yield" };
  const rows = read("data/index.json").filter((c) => c.view).map(({ ticker, company }) => {
    const v = read(`view/${encodeURIComponent(ticker)}.json`), o = { t: ticker, n: company.replace(/ (Limited|Ltd\.?)$/i, ""), s: v.sector || "", i: v.industry || "", lend: v.lender || v.sector === "Insurance" || undefined };
    for (const r of v.ratios) if (KEY[r.name]) o[KEY[r.name]] = typeof r.value === "number" ? r.value : +String(r.value).replace(/[^\d.-]/g, "");
    const q = v.quarters.filter((x) => x.sales !== null && x.profit !== null), last = q.at(-1), was = last && q.find((x) => order(x.period) === order(last.period) - 4);
    if (last) { o.q = last.period; o.sales = last.sales; o.profit = last.profit; if (was) { if (was.sales > 0) o.sy = +((last.sales / was.sales - 1) * 100).toFixed(1); o.was = was.profit; if (was.profit > 0 && last.profit > 0) o.py = +((last.profit / was.profit - 1) * 100).toFixed(1); } }
    if (v.filed?.[0] === last?.period) o.filed = v.filed[1];
    const from = new Date(v.close.date); from.setFullYear(from.getFullYear() - 1); const p0 = v.prices.find((p) => new Date(p[0]) >= from);
    if (p0 && new Date(p0[0]) - from < 21 * 864e5) o.y1 = +((v.close.price / p0[1] - 1) * 100).toFixed(1);
    if (v.people) o.signs = (v.people.signs || []).length;
    o.m = v.measures.filter((m) => m.points.length).map((m) => [m.id, m.name, m.unit, m.points.at(-1).period, m.points.at(-1).value, m.note || ""]);
    return o;
  });
  writeFileSync(new URL("data/all.json", OUT), JSON.stringify(rows));
  return rows;
}
if (process.argv[1]?.endsWith("/all.mjs")) console.log(writeAll(new URL("../docs/", import.meta.url)).length);
