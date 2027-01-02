"""Bonuses, splits, rights issues, buybacks, demergers and dividends of a company, from the NSE's own list.
python3 -I pipeline/company/actions.py [T ...] : writes data/next/timeline/T/actions.json, skipping files less than a day old"""
import json, os, glob, subprocess, sys, time
from datetime import date
from urllib.parse import quote
to, bad = date.today().strftime('%d-%m-%Y'), []
for t in sys.argv[1:] or sorted(os.path.basename(f)[:-5] for f in glob.glob('data/next/view/*.json')):
    f = f'data/next/timeline/{t}/actions.json'; os.makedirs(os.path.dirname(f), exist_ok=True)
    if os.path.exists(f) and time.time() - os.path.getmtime(f) < 86400: continue
    for n in range(4):
        r = subprocess.run(['curl', '-sL', '-m', '40', '-A', 'vaada/0.1', f'https://www.nseindia.com/api/corporates-corporateActions?index=equities&symbol={quote(t, safe="")}&from_date=01-01-1995&to_date={to}'], capture_output=True)
        try:
            d = json.loads(r.stdout); d = d if isinstance(d, list) else d['data']
            json.dump([{k: x.get(k) for k in ('exDate', 'subject', 'faceVal', 'series')} for x in d], open(f, 'w')); break
        except Exception: time.sleep(4*(n+1))
    else: bad.append(t); print('FAILED', t, flush=True)
    time.sleep(.5)
print('done', 'missing', bad)
