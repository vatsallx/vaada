"""Legal filings found by late.py that a company's page does not cite yet.
python3 -I pipeline/company/late-todo.py : writes data/next/people/_late/_todo.json"""
import json, glob, re, os
from collections import Counter
END = re.compile(r'set aside|quash|dropp|in favou?r of the company|allowed the appeal|dismiss|withdrawn|nil demand|reduced', re.I)
def crore(s):
    v = [0]
    for m in re.finditer(r'(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*/?-?\s*(crores?|crs?\b|lakhs?|lacs?|millions?|mn\b)?', s, re.I):
        try: n = float(m[1].replace(',', ''))
        except ValueError: continue
        u = (m[2] or '').lower()
        v.append(n if u.startswith('cr') else n/100 if u.startswith('la') else n/10 if u.startswith('m') else n/1e7)
    return max(v)
out, unread = [], []
for f in sorted(glob.glob('data/next/people/_late/*.json')):
    t = os.path.basename(f)[:-5]; p = f'data/next/people/{t}/people.json'
    if t.startswith('_') or not os.path.exists(p): continue
    page = open(p).read()
    for x in json.load(open(f)):
        if x['url'].split('/')[-1] in page: continue
        if 'bad' in x: unread.append(dict(t=t, day=x['day'], url=x['url'], why=x['bad']))
        elif 'text' in x: out.append(dict(t=t, day=x['day'], url=x['url'], cr=round(crore(x['text']), 2), win=bool(END.search(x['text'])), text=x['text']))
big = [o for o in out if o['cr'] >= 10 or o['win']]
json.dump(dict(look=big, small=[o for o in out if o not in big], unread=unread), open('data/next/people/_late/_todo.json', 'w'), ensure_ascii=False, indent=1)
print('not cited', len(out), 'to look at', len(big), 'companies', len({o['t'] for o in big}), 'unread', Counter(u['why'] for u in unread))
print(Counter(o['t'] for o in big).most_common(60))
