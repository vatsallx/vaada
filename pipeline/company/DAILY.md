# Every day: bring pages up to date

Project folder: this repository. Facts only; wrong is far worse than missing. Work only in this project.

1. `node pipeline/company/due.mjs`. Nothing under NUMBERS or READ: on Mondays do step 2 for prices only, otherwise stop. Say nothing was due.
2. Prices once a week (Monday), or whenever step 3 runs: `node pipeline/company/weekly.mjs` (about half a minute), then publish. Anything under SPLIT goes through `update.mjs T`; anything under FAILED is run once more, and named in the report if it fails again.
3. NUMBERS and WAIT T...: `node pipeline/company/update.mjs T...` in the background (for WAIT it looks again for the presentation). Then `zsh pipeline/company/publish.sh "Results: T..."`. The new sales and profit are now live.
4. READ T...: groups of 4 to 5, one sonnet agent each, told to follow `pipeline/company/update.md`. If the PDFs are not on disk, run `tidy.mjs --back T` first. Run `update.mjs T` again first if READ shows a company whose documents came in later.
5. `zsh pipeline/company/judge.sh T...`, then one opus agent per 5 companies follows `pipeline/company/audit.md`. An earlier verdict exists: its fixes still hold where they apply; judge every block afresh.
6. `node pipeline/company/approve.mjs T...`. A company that is NOT READY must not lose its page: put its last good view back, and say so.
7. `zsh pipeline/company/publish.sh "..."`, open two of the pages live and look, `node pipeline/company/update.mjs --read T...`, `node pipeline/company/tidy.mjs --delete`.
8. Stop before the plan's limits run out (`get_usage`, 90%); what is left is still listed by due.mjs the next day.
