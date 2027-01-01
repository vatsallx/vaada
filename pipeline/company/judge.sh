#!/bin/zsh
# judge.sh T...: check the sheet, build without any verdict, write the checker's file
cd "$(dirname "$0")/../.."; for t in "$@"; do echo $t; done | xargs -P 6 -I{} sh -c 'node pipeline/company/check2.mjs "{}" 2>/dev/null | head -5; node pipeline/company/build.mjs "{}" raw 2>/dev/null; node pipeline/company/audit.mjs "{}" 2>/dev/null'
