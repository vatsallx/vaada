// The live lookup: GET /WIPRO reads that company's numbers from Screener there and then. A Cloudflare Worker; no keys, no storage.
// Only listed tickers, only for our site, and each company is read at most twice a day however many people look.
import { screenerPage, parseFinancials } from "../pipeline/screener.mjs";
import { short } from "../pipeline/short.mjs";
import tickers from "../docs/data/tickers.json" with { type: "json" };

const SITE = "https://vatsallx.github.io";
const known = new Map(tickers.map((t) => [t[0], t[2] || t[0]])); // BSE-only companies are filed under their code
const reply = (status, body, keep) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": SITE, "cache-control": keep ? "public, max-age=43200" : "no-store" } });

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET") return reply(405, {});
    const url = new URL(request.url);
    let ticker = "";
    try { ticker = decodeURIComponent(url.pathname.slice(1)).toUpperCase(); } catch {}
    if (!known.has(ticker)) return reply(404, {});
    const cache = globalThis.caches?.default;
    const key = `${url.origin}/${encodeURIComponent(ticker)}`;
    const hit = await cache?.match(key);
    if (hit) return hit;
    try {
      const n = short(parseFinancials(ticker, await screenerPage(known.get(ticker))));
      const r = reply(200, n, true);
      if (cache) ctx.waitUntil(cache.put(key, r.clone()));
      return r;
    } catch (e) { return reply(/^no Screener page/.test(e.message) ? 404 : 502, {}); }
  },
};
