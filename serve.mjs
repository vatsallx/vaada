// The site, plus two small endpoints that build a company's page on demand. No dependencies.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("./", import.meta.url));
const ROOT = join(HERE, "web/");
const PORT = Number(process.env.PORT) || 4321;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };

const known = () => new Set(JSON.parse(readFileSync(join(ROOT, "data/tickers.json"), "utf8")).map((t) => t[0]));
const ready = (t) => existsSync(join(ROOT, "data", `${t}.json`));

// one company is built at a time; the rest wait their turn
const waiting = [];
let building = null;
const failed = new Map();
function next() {
  if (building || !waiting.length) return;
  building = waiting.shift();
  const t = building;
  const p = spawn("node", ["pipeline/run.mjs", t], { cwd: HERE, stdio: "ignore" });
  p.on("close", (code) => {
    if (code !== 0) { let why = "failed"; try { why = JSON.parse(readFileSync(join(HERE, "data/work", t, "status.json"), "utf8")).why || why; } catch {} failed.set(t, why); }
    building = null; next();
  });
}
function state(t) {
  if (ready(t)) return { state: "ready" };
  if (building === t) { try { return JSON.parse(readFileSync(join(HERE, "data/work", t, "status.json"), "utf8")); } catch { return { state: "building", step: "finding" }; } }
  if (waiting.includes(t)) return { state: "building", step: "waiting", ahead: waiting.indexOf(t) + 1 };
  if (failed.has(t)) return { state: "failed", why: failed.get(t) };
  return { state: "none" };
}

// the reported numbers for any ticker: one page read from Screener, kept on disk, no model involved
const fetching = new Map();
function numbers(t) {
  const file = join(HERE, "data/raw", t, "financials.json");
  const read = () => { const f = JSON.parse(readFileSync(file, "utf8")); return { source: f.source, basis: f.basis, tables: Object.values(f.tables) }; };
  if (existsSync(file)) return Promise.resolve(read());
  if (!fetching.has(t)) fetching.set(t, new Promise((done) => {
    spawn("node", ["pipeline/financials.mjs", t], { cwd: HERE, stdio: "ignore" }).on("close", (code) => { fetching.delete(t); done(code === 0 && existsSync(file) ? read() : null); });
  }));
  return fetching.get(t);
}

createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const json = (code, body) => res.writeHead(code, { "content-type": TYPES[".json"], "cache-control": "no-store" }).end(JSON.stringify(body));

  const api = path.match(/^\/api\/(status|build)\/([A-Z0-9&-]{1,20})$/);
  if (api) {
    const [, what, t] = api;
    if (!known().has(t)) return json(404, { state: "unknown" });
    if (what === "build") {
      if (req.method !== "POST") return json(405, {});
      if (!ready(t) && building !== t && !waiting.includes(t)) { failed.delete(t); waiting.push(t); next(); }
    }
    return json(200, state(t));
  }

  const num = path.match(/^\/api\/numbers\/([A-Z0-9&-]{1,20})$/);
  if (num) {
    if (!known().has(num[1])) return json(404, {});
    const n = await numbers(num[1]);
    return n && n.tables.length ? json(200, n) : json(404, {});
  }

  if (!extname(path)) path = "/index.html"; // /INFY opens the app, which reads the ticker from the address
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(PORT, () => console.log(`Vaada on http://localhost:${PORT}`));
