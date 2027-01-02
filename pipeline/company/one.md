# Read a new company once, in full

Company T has no page yet. Read `pipeline/company/read.md` first: every rule there about what may be used, units, periods, quotes, pictures and bases holds. Write `data/next/work/T.sheet.json` from nothing. What differs:

1. Start with the pack, `data/next/work/T.pack.txt`. Then search the full text in `data/raw/T/` with grep: F = results filing, R = results press release, P = presentation, M = monthly sales, AR = annual report, no letter = call; then the quarter (pages are split by form feeds). Use the words this kind of business uses.
2. Aim for 5 to 8 measures in all (banks, lenders and insurers up to 12), the ones a person would ask about first in this business, and make each line 12 quarters long, Q3FY24 to Q2FY27, newest quarters first. A page is read by a person: a weak chart makes it worse. Best are ones that say how the business runs; then sales of one part of it, or home sales against exports. Never company-wide sales or profit, or a growth rate when the amount itself is available.
3. Faults a checker finds most often, so avoid them: a half-year, nine-month or year-to-date figure filed as a quarter (ratios too: banks print "Quarterly" and "Cumulative" columns side by side); "~", "about", "over", "nearly", "c." taken as exact; older quarters from before a merger, a sale or a restatement joined to newer ones; standalone joined to consolidated; last year's column taken for this year's; a chart's numbers in the wrong order.
4. Growth spoken on calls is a line only if it is always the same thing and always management's own exact number.
5. At least 4 quarters in a row or 3 years, and not ended more than 3 quarters ago. If a company truly publishes little, a short honest page is right.
6. One `mix` or two if the documents print shares for the newest period.

7. Put the unit in the unit, never in the name: "Gas sold" in "million cubic metres", not "Gas sold, MMSCM". Spell out short forms in names and parts ("Participating", not "Par").
8. In a results filing that lists divisions, take the whole division from the total table, not its share of one segment; money billed between divisions is not sales.

Write only `data/next/work/T.sheet.json`; keep temporary files in a folder of your own inside the session scratchpad. Run `node pipeline/company/check2.mjs T` until it lists no errors. No internet, no commits. Reply with one line per company: measures, and anything doubtful.
