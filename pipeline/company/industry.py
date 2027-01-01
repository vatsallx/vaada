# Industry totals from the bodies that publish them, month by month: data/next/industry -> docs/data/industry.json
# GitHub runs it every day (.github/workflows/industry.yml)
# python3 -I pipeline/company/industry.py [fetch]   needs pdftotext
import json, os, re, subprocess, sys, time, urllib.parse, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); D = f'{ROOT}/data/next/industry'
MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(); FETCH = 'fetch' in sys.argv
num = lambda s: float(s.replace(',', ''))
def get(url, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path): return True
    if not FETCH: return False
    code = subprocess.run(['curl', '-sL', '-m', '40', '-A', 'vaada/0.1', '-o', path, '-w', '%{http_code}', url], capture_output=True, text=True).stdout
    ok = code == '200' and (not path.endswith('.pdf') or open(path, 'rb').read(5) == b'%PDF-')
    if not ok and os.path.exists(path): os.remove(path)
    time.sleep(1); return ok
def text(path): return subprocess.run(['pdftotext', '-layout', path, '-'], capture_output=True, text=True).stdout
def page(url, name):
    p = f'{D}/{name}'
    if FETCH and os.path.exists(p): os.remove(p)
    return open(p, encoding='utf8', errors='ignore').read() if get(url, p) else ''
today = datetime.date.today(); months = []; y, m = 2024, 10
while (y, m) < (today.year, today.month): months.append((y, m)); m += 1; y, m = (y + 1, 1) if m > 12 else (y, m)

# mutual funds: AMFI's monthly report
assets, equity = [], []
for y, m in months:
    p, u = f'{D}/amfi/{y}-{MON[m-1]}.pdf', f'https://portal.amfiindia.com/spages/am{MON[m-1]}{y}repo.pdf'
    if not get(u, p): continue
    t = text(p); num_ = r'(-?[\d,]+(?:\.\d+)?)'
    said = re.search(r'(january|february|march|april|may|june|july|august|september|october|november|december)\W{0,6}(20\d\d)', t, re.I)
    if said and (said[1][:3].lower(), int(said[2])) != (MON[m-1], y): print('amfi: month does not match', p, said[0]); continue
    def line(name):
        r = re.search(name + r'\s+' + r'\s+'.join([num_] * 7), t); return [num(x) for x in r.groups()] if r else None
    g, e = line(r'Grand Total'), line(r'Sub Total ?- ?II(?: \([ivx+]+\))?')
    # schemes, accounts, money in, money out, net, assets at month end, average assets; in less out must equal net
    for r in (g, e):
        if r and abs(r[2] - r[3] - r[4]) > 1: print('amfi: sums fail', p, r)
    if g and abs(g[2] - g[3] - g[4]) <= 1: assets.append([f'{y}-{m:02d}', round(g[5] / 1e5, 1), u])
    if e and abs(e[2] - e[3] - e[4]) <= 1: equity.append([f'{y}-{m:02d}', round(e[4]), u])

# telephone and broadband customers: the telecom regulator's monthly press release
phones, net = {}, {}
LONG = 'january february march april may june july august september october november december'.split()
html = page('https://www.trai.gov.in/release-publication/reports/telecom-subscriptions-reports', 'trai.html')
for h in dict.fromkeys(re.findall(r'href="(/sites/default/files/[^"]+\.pdf)"', html)):
    if not re.search(r'PR|Press', h): continue
    p = f'{D}/trai/{re.sub(r"[^A-Za-z0-9.-]", "_", urllib.parse.unquote(h[21:]))}'; u = 'https://www.trai.gov.in' + h
    if not get(u, p): continue
    # a release names its own month far more often than the one before it
    t = text(p); said = [(a.lower(), b) for a, b in re.findall(r'(?:as on|in the month of)\s+(?:\d+\s*(?:st|th|nd|rd)?\s+)?(' + '|'.join(LONG) + r')\W+(20\d\d)', t, re.I)]
    w = max(set(said), key=said.count) if said else None
    tel = re.search(r'Total Telephone Subscribers \(Million\)\s+([\d,.]+)\*?\s+([\d.]+)\*?\s+([\d,.]+)', t)
    if not tel: continue
    if not w: print('trai: no month', h); continue
    k = f'{w[1]}-{LONG.index(w[0])+1:02d}'; a, b, c = (num(x) for x in tel.groups())
    if abs(a + b - c) > .03: print('trai: sums fail', k, a, b, c); continue
    phones[k] = [k, round(c, 1), u]
    bb = re.search(r'Total Broadband Subscri(?:bers|ptions)\s+([\d,.]+)\*?\s*\|?\s*([\d,.]+)\*?\s+(-?[\d.]+)%', t)
    if bb and abs((num(bb[2]) / num(bb[1]) - 1) * 100 - float(bb[3])) < .02: net[k] = [k, round(num(bb[2]), 1), u]

# vehicles registered: the dealers' association. Releases before May 2026 leave out Telangana, so they stay out here; trucks and tractors still miss it in the newest month, so neither is drawn.
# each release has the month, the month before and the year before. The newest release wins
cars, bikes = {}, {}
html = page('https://fada.in/press-release-list.php', 'fada.html')
rel = []
for h in dict.fromkeys(re.findall(r'href="(images/press-release/[^"]+\.pdf)"', html)):
    if re.search(r'Vehicle Retail Data|Press_Release_[A-Z][a-z]{2}_\d\d\.pdf', h) and not re.search(r'Festive|Navratri', h): rel.append(h)
short = {n: i + 1 for i, n in enumerate(MON)}
for h in rel:
    u = 'https://fada.in/' + urllib.parse.quote(h); p = f'{D}/fada/{re.sub(r"[^A-Za-z0-9.-]", "_", h.split("/")[-1])}'
    if not get(u, p): continue
    t = text(p); head = None
    for z in re.finditer(r"All India Vehicle Retail Data for ([A-Z][a-z]{2})[a-z]*\W{0,3}(?:20)?(\d\d)\s*\n\s*CATEGORY([^\n]+)", t):
        if z[1].lower() in short and len([1 for mm, _ in re.findall(r"([A-Z][a-z]{2})[a-z]*\W{1,2}(?:20)?(\d\d)", z[3]) if mm.lower() in short]) >= 3: head = z; break
    if not head: print('fada: no table', h); continue
    cols = [f'20{yy}-{short[mm.lower()]:02d}' for mm, yy in re.findall(r"([A-Z][a-z]{2})[a-z]*\W{1,2}(?:20)?(\d\d)", head[3]) if mm.lower() in short][:3]; body = t[head.end():head.end() + 4000]
    if len(cols) != 3: print('fada: columns', h, head[3]); continue
    if cols[0] < '2026-05': continue
    for name, into in (('PV', cars), ('2W', bikes)):
        r = re.search(r'^\s*' + name + r'\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+(-?[\d.]+)%\s+(-?[\d.]+)%', body, re.M)
        if not r: print('fada: no row', name, h); continue
        v = [int(num(x)) for x in r.groups()[:3]]
        if abs((v[0] / v[1] - 1) * 100 - float(r[4])) > .02 or abs((v[0] / v[2] - 1) * 100 - float(r[5])) > .02: print('fada: change fails', name, h); continue
        for c, x in zip(cols, v):
            if c in into and abs(into[c][1] / x - 1) > .03: print('fada: revised', name, c, 'from', x, 'to', into[c][1])
            into.setdefault(c, [c, x, u])
        # beside the same month a year earlier, as this release counts it
        if len(into[cols[0]]) == 3: into[cols[0]].append(round((into[cols[0]][1] / v[2] - 1) * 100, 2))

# electricity made from coal, gas, hydro and nuclear plants: the power ministry's daily report at each month end runs from 1 April, so a month is one less the one before
power, run = {}, {}
n = r'(-?[\d,]+(?:\.\d+)?)'
for y, m in [(2024, 9)] + months:
    last = (datetime.date(y + m // 12, m % 12 + 1, 1) - datetime.timedelta(1)).day; iso = f'{y}-{m:02d}-{last}'
    p, u = f'{D}/power/{iso}.pdf', f'https://npp.gov.in/public-reports/cea/daily/dgr/{last}-{m:02d}-{y}/dgr1-{iso}.pdf'
    if not get(u, p): continue
    t = text(p); day = re.search(r'Overview\s+(\d+)-([A-Z][a-z]{2})-(\d{4})', t)
    if not day or (int(day[1]), day[2].lower(), int(day[3])) != (last, MON[m-1], y): print('power: wrong day', iso, day and day[0]); continue
    part = t[t.rindex('ALL INDIA'):]
    # monitored capacity aside, a row ends: today's plan, today, year's plan, year so far, difference, percent
    def so_far(name):
        r = re.search(r'^\s*' + name + r'(?=\s)(.*)$', part, re.M); v = [num(x) for x in re.findall(n, r[1])] if r else []
        return v[-3] if len(v) >= 4 and abs(v[-3] - v[-4] - v[-2]) < .05 else v[-2] if len(v) >= 3 and abs(v[-2] - v[-3] - v[-1]) < .05 else None # no percent where nothing was planned
    parts = [so_far(x) for x in ('THERMAL', 'NUCLEAR', 'HYDRO', r'Bhutan IMP\.')]; total = so_far('Total')
    if total is None or None in parts or abs(sum(parts) - total) > .1: print('power: sums fail', iso, parts, total); continue
    run[(y, m)] = (total - parts[3], u) # what was made here, without what came from Bhutan
for y, m in months:
    if (y, m) not in run or (m != 4 and (y - (m == 1), (m - 2) % 12 + 1) not in run): continue
    v = run[(y, m)][0] - (0 if m == 4 else run[(y - (m == 1), (m - 2) % 12 + 1)][0]); power[f'{y}-{m:02d}'] = [f'{y}-{m:02d}', round(v / 1000, 1), run[(y, m)][1]]

# fuel used: the oil ministry's monthly table, thousand tonnes
petrol, diesel, lpg = {}, {}, {}
SITE = 'https://ppac.gov.in/consumption/products-wise'
for fy in range(2024, today.year + (today.month >= 4)):
    p = f'{D}/fuel/{fy}.json'
    if FETCH:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        r = subprocess.run(['curl', '-sL', '-m', '40', '-A', 'vaada/0.1', '-d', f'financialYear={fy}-{fy+1}&reportBy=1&pageId=43', 'https://ppac.gov.in/AjaxController/getConsumptionPetroleumProductsChartData'], capture_output=True, text=True).stdout
        if r.startswith('{"result":[{'): open(p, 'w').write(r)
        else: print('fuel: no answer', fy)
    if not os.path.exists(p): continue
    for r in json.load(open(p))['result']:
        m = LONG.index(r['month'].lower()) + 1; k = f'{fy + (m < 4)}-{m:02d}'
        for name, into in (('ms', petrol), ('hsd', diesel), ('lpg', lpg)):
            if r.get(name): into[k] = [k, round(r[name] / 1000, 2), SITE]

# general insurance: the industry council's monthly report has the month beside the same month a year earlier
general = {}; seen = {}
html = page('https://www.gicouncil.in/flash-figures', 'gi.html')
for h in dict.fromkeys(re.findall(r'/Industry%20Statistics/Flash%20Figures/[^"\']+?\.pdf', html)):
    p, u = f'{D}/gi/{h.split("/")[-1]}', 'https://www.gicouncil.in' + h
    if not get(u, p): print('gi: no file', h); continue
    t = text(p); w = re.search(r'(?:Upto|month of|for)\s+(' + '|'.join(LONG) + r')\W+(20\d\d)', t, re.I); g = re.search(r'Grand Total\s+' + r'\s+'.join([n] * 2) + r'\s+(-?[\d.]+)%\s+' + r'\s+'.join([n] * 2) + r'\s+(-?[\d.]+)%', t)
    if not w or not g: print('gi: unread', h); continue
    a, b, c = num(g[1]), num(g[2]), float(g[3]); k = f'{w[2]}-{LONG.index(w[1].lower())+1:02d}'; was = f'{int(k[:4])-1}{k[4:]}'
    if abs((a / b - 1) * 100 - c) > (.06 if re.search(r"^\d*-?\d+\.\d$", g[3]) else .02): print('gi: change fails', k); continue
    general[k] = [k, round(a), u, c]; seen[was] = [was, round(b), u]; 
    run[('gi', k)] = (num(g[4]), a)
for k, v in seen.items(): general.setdefault(k, v)
for (tag, k), (so, a) in [(x, y) for x, y in run.items() if x[0] == 'gi']: # the year so far must grow by the month
    y, m = int(k[:4]), int(k[5:]); before = run.get(('gi', f'{y - (m == 1)}-{(m - 2) % 12 + 1:02d}'))
    if m != 4 and before and abs(so - before[0] - a) > .02 * a: print('gi: year so far moves by', round(so - before[0]), 'and the month is', round(a), k)

# life insurance: premium from new policies, single payments included, from the council's own form, a year and then a month
life = {}; seen = {}
U = 'https://www.lifeinscouncil.org/industry%20information/nbp.aspx'; Y, M = 'ctl00$MainContent$drplistyear', 'ctl00$MainContent$drplistmonth'
def post(t, d):
    a = ['curl', '-sL', '-m', '60', '-A', 'vaada/0.1']
    for k, v in {**dict(re.findall(r'name="(__\w+)"[^>]*value="([^"]*)"', t)), **d}.items(): a += ['--data-urlencode', f'{k}={v}']
    time.sleep(1); return subprocess.run(a + [U], capture_output=True, text=True, errors='ignore').stdout
want = [(y, m) for y, m in months if y >= 2025 and not os.path.exists(f'{D}/life/{y}-{m:02d}.html')]
if FETCH and want:
    os.makedirs(f'{D}/life', exist_ok=True); first = page(U, 'life.html')
    for y in sorted({y for y, _ in want}):
        t = post(first, {Y: str(y)[2:], '__EVENTTARGET': Y, '__EVENTARGUMENT': ''})
        for m in [m for a, m in want if a == y]:
            if f'value="{MON[m-1].title()}-"' not in t: print('life: not offered', y, m); continue
            r = post(t, {Y: str(y)[2:], M: f'{MON[m-1].title()}-', 'ctl00$MainContent$btngetdata': 'Get Data'})
            if 'GRAND TOTAL' in r: open(f'{D}/life/{y}-{m:02d}.html', 'w').write(r)
            else: print('life: no table', y, m)
for y, m in months:
    p = f'{D}/life/{y}-{m:02d}.html'
    if not os.path.exists(p): continue
    t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', open(p).read())); k = f'{y}-{m:02d}'; was = f'{y-1}-{m:02d}'
    g, q = (re.search(name + r' ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) (-?[\d.]+)%', t) for name in ('GRAND TOTAL', 'PRIVATE TOTAL')); i = t.find('LIFE INSURANCE CORPORATION OF INDIA'); l = re.search(r'Total ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) (-?[\d.]+)%', t[i:])
    if not (g and q and l) or any(abs(float(q[j]) + float(l[j]) - float(g[j])) > .05 for j in (1, 2, 3, 4)): print('life: sums fail', k); continue
    a, b = float(g[1]), float(g[3]); life[k] = [k, round(a), U, round((a / b - 1) * 100, 2)]; seen[was] = [was, round(b), U]; run[('life', k)] = (float(g[2]), a)
for k, v in seen.items(): life.setdefault(k, v)
for (tag, k), (so, a) in [(x, y) for x, y in run.items() if x[0] == 'life']:
    y, m = int(k[:4]), int(k[5:]); before = run.get(('life', f'{y - (m == 1)}-{(m - 2) % 12 + 1:02d}'))
    if m != 4 and before and abs(so - before[0] - a) > .02 * a: print('life: year so far moves by', round(so - before[0]), 'and the month is', round(a), k)

out = {}
def add(sector, name, unit, label, points, draw='bars', flow=False):
    pts = sorted(points.values() if isinstance(points, dict) else points)
    # only an unbroken run of months, ending with the newest
    at = lambda q: int(q[0][:4]) * 12 + int(q[0][5:])
    while any(at(b) - at(a) != 1 for a, b in zip(pts, pts[1:])): pts = pts[1:]
    if len(pts) >= 6: out.setdefault(sector, []).append({'name': name, 'unit': unit, 'label': label, 'draw': draw, **({'flow': True} if flow else {}), 'points': pts})
add('Markets and wealth', 'Money held in mutual funds', '₹ lakh crore', 'Mutual fund association, AMFI', assets)
add('Markets and wealth', 'Net money into equity funds', '₹ crore', 'Mutual fund association, AMFI', equity, flow=True)
# from January 2026 the regulator counts machine connections too, so older totals are not comparable and stay out
now = lambda d: {k: v for k, v in d.items() if k >= '2026-01'}
add('Telecom', 'Telephone connections, machines included', 'million', 'Telecom regulator, TRAI', now(phones), 'line')
add('Telecom', 'Broadband connections, machines included', 'million', 'Telecom regulator, TRAI', now(net), 'line')
add('Vehicle makers', 'Cars registered', '', 'Vehicle dealers, FADA', cars); add('Vehicle makers', 'Two-wheelers registered', '', 'Vehicle dealers, FADA', bikes)
add('Power', 'Electricity made, without solar and wind', 'billion units', 'Central Electricity Authority', power)
add('Oil and gas', 'Petrol used', 'million tonnes', 'Oil ministry, PPAC', petrol); add('Oil and gas', 'Diesel used', 'million tonnes', 'Oil ministry, PPAC', diesel); add('Oil and gas', 'Cooking gas used', 'million tonnes', 'Oil ministry, PPAC', lpg)
add('Insurance', 'New life insurance premiums', '₹ crore', 'Life Insurance Council', life); add('Insurance', 'General insurance premiums', '₹ crore', 'General Insurance Council', general)
# what the site already shows stays: a source that is down today, or drops its old files, takes nothing away
DOCS = f'{ROOT}/docs/data/industry.json'; was = json.load(open(DOCS)) if os.path.exists(DOCS) else {}; first = json.loads(json.dumps(was))
for sector, xs in was.items():
    for o in xs:
        z = next((z for z in out.get(sector, []) if z['name'] == o['name']), None)
        if not z: print('kept as it was:', sector, o['name']); out.setdefault(sector, []).insert(xs.index(o), o); continue
        pts = {q[0]: q for q in o['points']}
        for q in z['points']:
            old = pts.get(q[0])
            # a large change to a month already shown is a bad read until someone looks
            if old and abs(q[1] - old[1]) > .1 * abs(old[1]): print('CHANGED A LOT, kept the old one:', o['name'], q[0], old[1], q[1]); continue
            pts[q[0]] = q + old[3:] if old and len(q) == 3 else q
        del out[sector][out[sector].index(z)]; add(sector, o['name'], z['unit'], z['label'], pts, z['draw'], z.get('flow', False)); out[sector].insert(xs.index(o), out[sector].pop())
out = {s: out[s] for s in [*was, *(s for s in out if s not in was)]}
for path in (DOCS, f'{ROOT}/web/data/industry.json'):
    if out != first and os.path.isdir(os.path.dirname(path)): json.dump(out, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
print('same as before' if out == first else 'NEW NUMBERS')
for s, x in out.items():
    for z in x: print(s, '|', z['name'], len(z['points']), [(a, b) for a, b, *_ in z['points']][:2], '…', [(a, b) for a, b, *_ in z['points']][-14:])
