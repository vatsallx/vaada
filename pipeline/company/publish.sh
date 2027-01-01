#!/bin/zsh
# publish.sh "commit title": rebuild the site from what is built, commit, push
cd "$(dirname "$0")/../.." || exit 1
node pipeline/tickers.mjs && git pull -q --rebase --autostash && node pipeline/site.mjs || exit 1
git add -A
git ls-files | grep -qE '^(data/|web/data/)' && { echo "private data tracked, stopping"; exit 1; }
git commit -q -m "$1

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git push -q && git log --oneline -1
