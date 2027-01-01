# Add the new quarter

Company T has a good page and has just reported. Read `pipeline/company/read.md` first: every rule there holds. `data/next/work/T.sheet.json` is the page's sheet. Keep it, and bring every line in it up to the new quarter.

1. New documents are in `data/raw/T/` with the new quarter in their names (P = presentation, F = results filing, R = press release, no letter = call). Read those first, then the older ones only to settle a doubt.
2. Line ids (S12) in the pack may have moved. For every measure, check in `data/next/work/T.pack.txt` that its ids still point at the same line, and correct them.
3. For every measure, find the new quarter: same thing, same basis, same unit as the line it joins. If this quarter's document restates an older quarter, the newer document's figure replaces it, and older quarters on the old basis go.
4. Bring `mix` to the new period if the documents print it.
5. Add no measure and drop none, unless the company has stopped printing it. Say so if it has.

Write only `data/next/work/T.sheet.json`; keep temporary files in a folder of your own. Run `node pipeline/company/check2.mjs T` until it lists no errors. Reply with one line per company: measures that got the new quarter, measures that did not and why, anything restated.
