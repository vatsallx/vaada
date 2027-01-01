# Fill a thin page

The page of company T shows fewer than three measures. Find more, without lowering the bar. Read `pipeline/company/read.md` first: every rule there about what may be used, units, periods, quotes and bases still holds. What differs:

1. `data/next/work/T.sheet.json` already exists. Keep what is good in it, repair what the check now rejects (a line id may have changed), and add to it. `about` stays as it is.
2. After the pack, search the full text in `data/raw/T/`: F = results filing, R = results press release, P = presentation, M = monthly sales, no letter = call; then the quarter. Search with grep for the words this kind of business uses (volumes, capacity, orders, dealers, outlets, exports, market share, electric, customers, realisation). Press releases and management's opening words often give the same figure every quarter: that makes a line, each quarter with its own quote, document and page (pages are split by form feeds).
3. Up to 6 `extra` measures. Aim for 4 to 6 measures in all. Best are ones that say how the business runs; then sales of one part of it, home sales against exports, or sales by brand. Never company-wide sales or profit, a number the page already shows as a division, or a growth rate when the amount itself is available.
4. Lines headed "monthly sales releases" are exact quarterly units sold: use them, unit "", at most four of them.
5. Growth spoken on calls ("volume grew 9%") is a line only if it is always the same thing (same business, same basis, year on year) and always management's own exact number. A range, "about", "nearly", "high single digit" is not a number.
6. At least 4 quarters in a row or 3 years, and not ended more than 3 quarters ago. Look for the newest quarters first. If a company truly publishes nothing more, say so: a short honest page is better than a weak chart.

Write only `data/next/work/T.sheet.json`. Run `node pipeline/company/check2.mjs T` until it lists no errors. Reply with one line per company: what you added, and anything doubtful.
