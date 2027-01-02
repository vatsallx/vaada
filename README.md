# Vaada

Everything public about an Indian listed company, in one place, clear in five minutes. Free, no sign-in: https://vatsallx.github.io/vaada/

## Run

    npm run dev

Then open http://localhost:4321. Needs Node 22 or later and `pdftotext` and `tesseract` (`brew install poppler tesseract`). No packages to install.

## What a page shows

Search covers about 5,670 companies on NSE and BSE. Every one has its Numbers: results, balance sheet, cash flow, ratios and shareholding. The larger ones have more:

| Part | What it is | Companies |
|---|---|---|
| Overview | Price, results, where sales come from, the measures that matter for that kind of business, rivals, owners | 300 |
| People | Who runs it, pay, court cases, auditors, warning signs | 225 |
| Timeline | The company's history | 80 |
| Promises | What management said on earnings calls next to what happened | 125 |

Overview charts and People facts link to the document they came from. Nothing here is a rating or a recommendation.

Where it comes from: company filings on NSE and BSE, annual reports, presentations, call transcripts, and Screener for the Numbers. NSE's public list of companies is refreshed by `node pipeline/tickers.mjs`; companies listed only on BSE are added by `node pipeline/bse.mjs`.

## How promises are read

`node pipeline/run.mjs TICKER` does all of it. The site runs the same command when a new ticker is opened.

1. `fetch.mjs` reads the company's page on screener.in, downloads the last 6 call transcripts it lists (`node pipeline/fetch.mjs TICKER 12` for more) (PDFs filed with BSE) and saves the reported numbers as `data/raw/TICKER/financials.json`.
2. A model reads each transcript whole, once, for promises. Rules: `pipeline/prompts/extract.md`. (`VAADA_LEAN=1` first cuts the transcript with code to about a quarter; cheaper, but it misses more, so it is off.)
3. Promises are matched to the reported numbers and to later calls, searched by key word. Rules: `pipeline/prompts/judge.md`.
4. A separate run that did not write the verdicts tries to knock down every kept, missed and dropped one. Rules: `pipeline/prompts/audit.md`.
5. `build.mjs` writes `web/data/TICKER.json`.

All three model steps use the mid model; `VAADA_READER` and `VAADA_JUDGE` change that. Steps 2 to 4 are done by Claude Code running headless, so the `claude` command must be signed in (run `claude`, then `/login`). Without it a new ticker stops at "Claude is signed out". The six companies already in `web/data/` were read by Claude agents following the same three rule files.

## What keeps it honest

Nothing reaches a page unless all of these hold. Checks 1 to 4 are plain code, not a model.

1. Every quote is in the transcript word for word.
2. Every reported number is in the saved financials exactly as cited.
3. Every promise found in a call is published, merged into another, or listed as left out with a reason. None can vanish.
4. Kept and missed carry evidence.
5. The audit confirmed it. Anything it doubts stays off the page.

`node pipeline/verify.mjs TICKER file.json` runs checks 1 to 4 on any step 2 or step 3 file.

## The promises count

"9 of 18 kept" counts promises that have come due: kept, missed and dropped. Pending promises are shown but not counted.

## Not done

- Promises are read from call transcripts only, not from investor presentations.
- A company whose calls are not on Screener, or come as scanned images, gets "No earnings calls on record".

## The overview page

Price, market value, results, company measures by quarter, splits and ownership. 300 companies have one. The code is in `pipeline/company/`; what it downloads and works out stays in `data/`, which is not published. It needs a Mac for the step that reads pictures.

1. `node pipeline/company/all.mjs TICKER` downloads the presentations, results filings, press releases, monthly sales releases, annual report and call transcripts, takes 12 quarters of results from NSE, reads the text inside chart pictures, and lifts every table and chart it can prove. No model. It ends with `data/next/work/TICKER.pack.txt`, a few pages picked out of several hundred.
2. A model reads that pack by the rules in `pipeline/company/read.md` and points at the lines that answer the measures for that sector (`sectors.mjs`). Most numbers are copied by code, not typed by the model.
3. `zsh pipeline/company/judge.sh TICKER` checks that every number is on the page cited, builds the page, and lays each chart next to its source page.
4. A second, stronger model that did not do the reading judges every chart by the rules in `pipeline/company/audit.md`. It can keep, fix or drop.
5. `node pipeline/company/approve.mjs TICKER` lists the company for publishing only if that judgement was made on exactly these numbers. Change a number and it must be judged again.

Each page gets a second, full reading of that company's documents by `pipeline/company/deep.md`, and steps 3 to 5 are repeated. The first 125 have had it; the 100 added on 1 January 2027 were read once in full by `pipeline/company/one.md`, then checked the same way.

New quarters: `pipeline/company/DAILY.md`. `due.mjs` asks which companies have reported, `update.mjs` collects the new quarter, `weekly.mjs` refreshes every price line in about half a minute, `tidy.mjs` removes documents that can be downloaded again.

The share price on a page is live: `worker/` asks Yahoo Finance, and the page asks again every 30 seconds while the market is open.

`node pipeline/company/show.mjs TICKER` prints a page as plain lines. A quarter that could not be proven is left empty, not guessed.

## Public copy

`node pipeline/crawl.mjs` saves the numbers of every listed company from Screener, slowly, and can be stopped and restarted. `node pipeline/site.mjs` then writes the public site to `docs/`, which GitHub Pages serves. Every listed company can be searched there. Transcripts and working files stay on this machine.

GitHub re-reads the numbers every Sunday (`.github/workflows/numbers.yml`) and publishes what changed. Run `git pull` before `site.mjs`; it keeps whichever numbers are newer.

When a visitor opens a company not read yet, `worker/` reads its numbers from Screener there and then (a Cloudflare Worker; `cd worker && npx wrangler deploy`). The saved copy is the fallback.

### The people

Who runs a company, what they did before, who came and went, and where each case stands. `people.py T` cuts the parts that matter out of the annual report and the exchange filings, a reader follows `people.md`, a second one checks every fact by `people-check.md`, and `people.mjs build T` refuses anything that was changed after the check. Cases come from company filings, court and regulator orders only, always with their present stage. Warning signs follow fixed rules in `people.mjs`, the same for every company: accounts the auditor qualified or drew attention to; a chair, chief executive, finance head or auditor who resigned in two years (not when a shareholder swaps the person it nominates); two of the top three jobs changing within a year; founders pledging 10% or more of their shares; an open criminal case, fraud probe, books investigation or agency search; and a case that is open, or was paid in two years, worth 5% or more of a year's profit.

### Across companies

`web/explore.js` holds four pages that all read one small file, `docs/data/all.json`, written by `pipeline/all.mjs`: **Latest** (newest results by the day they reached the exchange, from `filed.mjs`), **Sectors** (every company in a sector side by side), **Find** (plain conditions such as return on capital of at least 20%) and **Compare** (up to four companies on the same charts). A measure is only put side by side when both its meaning and its unit are the same.

### New results without a computer on

`.github/workflows/results.yml` runs every hour on GitHub. `new-results.mjs` adds a new quarter's sales and profit to a page only when the previous quarter in the same filings matches the page exactly. Run over all 225 companies with their last quarter hidden, it gave back 215 exactly, none wrong, and left 10 alone. The rest of a new quarter still needs the reading described above.

### Month by month

Car makers, Coal India, ports, airports and a broker tell the exchanges their figures every month, between quarterly results. `monthly.md` has the rules and `monthly.mjs check T` tests each figure against the one the company printed a year later. When a company restates a month, the newer filing is used. When what it counts changes, the line starts again from that month.

### Watchlist, Excel and the open data

The star beside a ticker keeps that company on the home page. The list stays in the visitor's own browser. **Excel**, under Numbers, makes a real `.xlsx` in the browser (`web/excel.js`): results, balance sheet, cash flow, owners, company measures, monthly figures, prices, and a sheet with the document and page behind every measure.

Everything on the site can be read by other programs, free and without a key:

- `https://vatsallx.github.io/vaada/data/all.json`: every company with an overview page, one line each.
- `https://vatsallx.github.io/vaada/view/TCS.json`: one company, with the source of every measure.
- `https://vatsallx.github.io/vaada/data/TCS.json`: its results, balance sheet, cash flow, ratios, owners and promises.
