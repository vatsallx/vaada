#!/bin/zsh
# relock.sh T...: after a change to code that only renames divisions, make the checker's files again and keep its verdict only if everything it judged is word for word the same
cd "$(dirname "$0")/../.."; W=data/next/work
for t in "$@"; do cp "$W/$t.audit.txt" "$W/$t.audit.was"; cp "$W/$t.audit.json" "$W/$t.audit.json.was"; done
zsh pipeline/company/judge.sh "$@" > /dev/null
for t in "$@"; do if cmp -s "$W/$t.audit.txt" "$W/$t.audit.was"; then echo "$t same, verdict stands"; else echo "$t CHANGED, needs the checker"; cp "$W/$t.audit.json.was" "$W/$t.audit.json"; fi; rm "$W/$t.audit.was" "$W/$t.audit.json.was"; done
