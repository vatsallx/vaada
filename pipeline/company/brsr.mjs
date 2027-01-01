// node pipeline/company/brsr.mjs TICKER : the yearly responsibility filing every large company must make, in the same format. Customers, dealers, suppliers, exports, products. No model.
import { writeFileSync, mkdirSync } from "node:fs";
import { execFile } from "node:child_process"; import { promisify } from "node:util";
const t = process.argv[2], get = async (u) => (await promisify(execFile)("curl", ["-sfL", "-m", "60", "-A", "vaada/0.1", u], { maxBuffer: 5e7 })).stdout;
const list = JSON.parse(await get(`https://www.nseindia.com/api/corporate-bussiness-sustainabilitiy?index=equities&symbol=${encodeURIComponent(t)}`)).data.filter((r) => /\.xml$/.test(r.xbrlFile || "")).sort((a, b) => b.fyTo - a.fyTo);
const un = (s) => s.replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim(), out = { years: [] };
for (const r of list.slice(0, 4)) {
  const x = await get(r.xbrlFile), fy = `FY${String(r.fyTo).slice(2)}`;
  const at = (tag, ctx) => { const m = x.match(new RegExp(`<[\\w-]+:${tag}\\s[^>]*?contextRef="${ctx}"[^>]*>([^<]*)<`)); return m && m[1] !== "" && !Number.isNaN(+m[1]) ? +m[1] : null; };
  const pair = (tag, ctx) => at(tag, ctx), pct = (v) => (v === null ? null : +(v * 100).toFixed(2));
  const row = (ctx) => ({ dealers: pair("NumberOfDealersOrDistributorsToWhomSalesAreMade", ctx), viaDealers: pct(pair("PercentageOfSalesToDealersOrDistributorsInTotalSales", ctx)), topDealers: pct(pair("PercentageOfSalesToTopTenDealersOrDistributorsInTotalSalesToDealersOrDistributors", ctx)), topSuppliers: pct(pair("PercentageOfPurchasesFromTopTenTradingHousesInTotalPurchasesFromTradingHouses", ctx)) });
  const names = {}; for (const m of x.matchAll(/<[\w-]+:(ProductOrServiceSoldByTheEntity|PercentageOfTotalTurnoverForProductOrServiceSold)\s[^>]*?contextRef="([^"]+)"[^>]*>([^<]*)</g)) (names[m[2]] ??= {})[m[1][0] === "P" && m[1].startsWith("Perc") ? "v" : "n"] = un(m[3]);
  out.years.push({ fy, basis: (x.match(/:ReportingBoundary\s[^>]*>([^<]*)</)?.[1] || "").trim(), url: r.attachmentFile, exports: pct(at("PercentageOfContributionOfExportsInTheTotalTurnoverOfTheEntity", "DCYMain")), states: at("NumberOfStatesWhereMarketServedByTheEntity", "DCYMain"), countries: at("NumberOfCountriesWhereMarketServedByTheEntity", "DCYMain"), products: Object.values(names).filter((p) => p.n && p.v).map((p) => ({ name: p.n, value: pct(+p.v) })), now: row("DCYMain"), before: row("DPYMain") });
}
mkdirSync(new URL("nse/", new URL("../../data/next/", import.meta.url)), { recursive: true }); writeFileSync(new URL(`nse/${t}.brsr.json`, new URL("../../data/next/", import.meta.url)), JSON.stringify(out, null, 1));
console.log(t, JSON.stringify(out.years.map((y) => ({ ...y, url: undefined }))));
