"""Cuts what a reader needs about the people: python3 -I pipeline/company/people.py T
Writes data/next/people/T/ar.txt (parts of the annual report, with line numbers) and filings.txt."""
import json, os, re, sys
T = sys.argv[1]; D = f'data/next/people/{T}/'
AR = next(f'data/raw/{T}/{a}.txt' for a in ('AR26', 'AR25', 'PROSPECTUS') if os.path.exists(f'data/raw/{T}/{a}.txt'))  # calendar year companies file AR25 last
L = open(AR, errors='ignore').read().split('\n')
EXTRA = '|outstanding litigation|criminal proceeding|regulatory proceeding|tax proceeding|economic offence|our management' if 'PROSPECTUS' in AR else ''
WANT = r'years of experience|brief (profile|resume)|board of directors|key managerial person|remuneration of|ratio of (the )?remuneration|inter-se|related to (any|each)|relative of|resign|cessation|ceased to be|other directorship|qualification|alumn|graduate|chartered accountant|show cause|penalt|adjudicat|criminal|sebi order|strictures|qualified opinion|emphasis of matter|disputed|contingent liab|founder' + EXTRA
score = [len(re.findall(WANT, x.lower())) for x in L]
keep = set()
for i, s in enumerate(score):
    if s and sum(score[max(0, i-15):i+16]) >= 3: keep.update(range(max(0, i-6), min(len(L), i+10)))
out, last = [], -2
for i in sorted(keep):
    if not L[i].strip(): continue
    if i > last + 3: out.append('---')
    out.append(f'{i+1}: {re.sub(r" {3,}", "  ", L[i])[:400]}'); last = i
open(D + 'ar.txt', 'w').write('\n'.join(out))
GROUP = {'PEOPLE': r'change in director|change in management|key managerial|resignation|appointment|cessation|re-appointment|demise', 'AUDITOR': r'auditor', 'LEGAL': r'litigation|penalt|show cause|adjudicat|order passed|action\(s\)|fraud|default|settlement order|investigation|search|survey|raid|income.tax|directorate|enforcement|cbi|show.cause|summons|arrest|regulatory|insolvency|nclt|arbitrat|court|tribunal|demand|warning|insider|whistle', 'RATING': r'credit rating'}
SKIP = r'trading window|record date|loss of share cert|issue of duplicate|newspaper|analysts/institutional|esop|allotment'
R = {k: [] for k in GROUP}
for x in json.load(open(D + 'news.json')):
    t = f"{x.get('desc') or ''} | {re.sub(chr(10), ' ', x.get('attchmntText') or '')}"
    if re.search(SKIP, t.lower()): continue
    for k, r in GROUP.items():
        if re.search(r, t.lower()): R[k].append(f"{x['an_dt'][:11]} | {t[:380]} | {x.get('attchmntFile') or ''}"); break
with open(D + 'filings.txt', 'w') as f:
    for k, v in R.items(): f.write(f'## {k}\n' + '\n'.join(v[:160]) + '\n')
print(T, 'ar', len('\n'.join(out))//1000, 'k', {k: len(v) for k, v in R.items()})
