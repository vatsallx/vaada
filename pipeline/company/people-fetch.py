"""Collects what the People section needs from the NSE, slowly: python3 -I pipeline/company/people-fetch.py [T ...]
Writes data/next/people/T/{reports,trades,trades12,pledge,news}.json, then runs people.py for T. Skips what is already there."""
import glob, json, os, subprocess, sys, time
from datetime import date
from urllib.parse import quote
now = date.today(); to = now.strftime('%d-%m-%Y'); fr = now.replace(year=now.year-1, day=min(now.day, 28)).strftime('%d-%m-%Y')
WANT = {'reports': 'annual-reports?index=equities&symbol={s}', 'trades': 'corporates-pit?index=equities&symbol={s}',
        'trades12': 'corporates-pit?index=equities&symbol={s}&from_date='+fr+'&to_date='+to,
        'pledge': 'corporate-pledgedata?index=equities&symbol={s}', 'news': 'corporate-announcements?index=equities&symbol={s}'}
ts = sys.argv[1:] or sorted(f.split('/')[-1][:-5] for f in glob.glob('data/next/view/*.json') if not os.path.exists(f"data/next/people/{f.split('/')[-1][:-5]}/public.json"))
bad = []
for t in ts:
    d = f'data/next/people/{t}/'; os.makedirs(d, exist_ok=True)
    for k, u in WANT.items():
        f = d+k+'.json'
        if os.path.exists(f): continue
        for n in range(3):
            r = subprocess.run(['curl', '-sL', '-m', '40', '-A', 'vaada/0.1', 'https://www.nseindia.com/api/'+u.format(s=quote(t, safe=''))], capture_output=True)
            try: json.loads(r.stdout); open(f, 'wb').write(r.stdout); break
            except Exception: time.sleep(5*(n+1))
        else: bad.append(f'{t} {k}'); print('FAILED', t, k, flush=True)
        time.sleep(.6)
    if os.path.exists(f'data/raw/{t}/AR26.txt') and os.path.exists(d+'news.json') and not os.path.exists(d+'ar.txt'):
        r = subprocess.run([sys.executable, '-I', 'pipeline/company/people.py', t], capture_output=True, text=True); print((r.stdout or r.stderr).strip()[-200:], flush=True)
print('done', len(ts), 'missing', bad)
