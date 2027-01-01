// The live lookup: GET /WIPRO reads that company's numbers from Screener there and then; GET /price/WIPRO its share price now and through the day, from Yahoo Finance. A Cloudflare Worker; no keys, no storage.
// Only listed tickers, only for our site, and each company is read at most twice a day however many people look.
import { screenerPage, parseFinancials } from "../pipeline/screener.mjs";
import { short } from "../pipeline/short.mjs";
import tickers from "../docs/data/tickers.json" with { type: "json" };

const SITE = "https://vatsallx.github.io";
const known = new Map(tickers.map((t) => [t[0], t[2] || t[0]])); // BSE-only companies are filed under their code
const reply = (status, body, keep) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": SITE, "cache-control": keep ? `public, max-age=${keep === true ? 43200 : keep}` : "no-store" } });

async function priceOf(t) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t)}.${known.get(t) === t ? "NS" : "BO"}?interval=5m&range=1d`, { headers: { "user-agent": "vaada/0.1" } });
  if (!r.ok) throw new Error(String(r.status));
  const c = (await r.json()).chart.result[0], m = c.meta, close = c.indicators?.quote?.[0]?.close || [], day = m.currentTradingPeriod.regular, now = Date.now() / 1000;
  if (m.currency !== "INR" || !(m.regularMarketPrice > 0)) throw new Error("no price");
  const points = (c.timestamp || []).map((x, i) => [x, close[i]]).filter((p) => p[1] > 0).map(([x, p]) => [x, Math.round(p * 100) / 100]);
  return { price: m.regularMarketPrice, before: m.chartPreviousClose ?? m.previousClose, at: m.regularMarketTime, open: now >= day.start && now < day.end && now - m.regularMarketTime < 1800, points };
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET") return reply(405, {});
    const url = new URL(request.url);
    const price = url.pathname.startsWith("/price/"); let ticker = "";
    try { ticker = decodeURIComponent(url.pathname.slice(price ? 7 : 1)).toUpperCase(); } catch {}
    if (!known.has(ticker)) return reply(404, {});
    const cache = globalThis.caches?.default;
    const key = `${url.origin}/${price ? "price/" : ""}${encodeURIComponent(ticker)}`;
    const hit = await cache?.match(key);
    if (hit) return hit;
    if (price) try { // one look at Yahoo serves everybody for 20 seconds
      const r = reply(200, await priceOf(ticker), 20);
      if (cache) ctx.waitUntil(cache.put(key, r.clone()));
      return r;
    } catch { return reply(502, {}); }
    try {
      const n = short(parseFinancials(ticker, await screenerPage(known.get(ticker))));
      const r = reply(200, n, true);
      if (cache) ctx.waitUntil(cache.put(key, r.clone()));
      return r;
    } catch (e) { return reply(/^no Screener page/.test(e.message) ? 404 : 502, {}); }
  },
};
