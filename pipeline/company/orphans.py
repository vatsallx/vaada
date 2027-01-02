# Quotes that rest on text someone saved without the original beside it: fetch the original and look for the words there
# python3 -I pipeline/company/orphans.py [T ...]   scans are read again with the Mac's own text reader
import json, os, re, subprocess, sys, html, zipfile, glob
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); R = f'{ROOT}/data/next/people'; P = f'{ROOT}/data/next/proof'
flat = lambda s: re.sub(r'[^a-z0-9]+', '', str(s).lower())
def under(d):
    for a, _, fs in os.walk(d):
        for f in fs: yield os.path.join(a, f)
def walk(x):
    if isinstance(x, dict):
        if 'quote' in x and str(x.get('src', '')).startswith('http'): yield x
        for v in x.values(): yield from walk(v)
    elif isinstance(x, list):
        for v in x: yield from walk(v)
def pdf(p):
    t = subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True, errors='ignore').stdout
    if len(flat(t)) > 200 * max(1, t.count('\f')): return t
    d = p[:-4] + '-pages'; os.makedirs(d, exist_ok=True)
    if not os.listdir(d): subprocess.run(['pdftoppm', '-r', '200', '-l', '12', '-png', p, f'{d}/p'])
    return t + ''.join(subprocess.run(['swift', f'{ROOT}/pipeline/company/ocr.swift', x], capture_output=True, text=True).stdout for x in sorted(glob.glob(d + '/*.png')))
seen = {}
def original(u):
    if u in seen: return seen[u]
    os.makedirs(P, exist_ok=True); p = f'{P}/{re.sub(r"[^A-Za-z0-9.]", "_", u[8:])[-120:]}'
    if not os.path.exists(p): subprocess.run(['curl', '-sL', '-m', '40', '-A', 'vaada/0.1', '-o', p, u])
    b = open(p, 'rb').read() if os.path.exists(p) else b''
    if b[:5] == b'%PDF-':
        if not p.endswith('.pdf'): os.rename(p, p + '.pdf'); p += '.pdf'
        t = pdf(p)
    elif b[:2] == b'PK':
        d = p + '-files'; os.makedirs(d, exist_ok=True); z = zipfile.ZipFile(p); t = ''
        for i, m in enumerate(z.infolist()):
            if m.is_dir() or m.file_size > 9e7: continue
            f = f'{d}/{i}{os.path.splitext(m.filename)[1].lower()[:5]}'; open(f, 'wb').write(z.read(m))
            t += pdf(f) if f.endswith('.pdf') else html.unescape(re.sub(r'<[^>]+>', ' ', open(f, errors='ignore').read()))
    else: t = re.sub(r'\\u0026', '&', b.decode('utf8', 'ignore')).replace('&amp;amp;', '&').replace('&amp;', '&'); t = html.unescape(re.sub(r'<[^>]+>', ' ', t)) + t
    seen[u] = (len(b), flat(t)); return seen[u]
for t in sys.argv[1:] or sorted(os.listdir(R)):
    pj = f'{R}/{t}/people.json'
    if not os.path.exists(pj): continue
    all_ = [p for p in under(f'{R}/{t}')]; base = {os.path.basename(x).rsplit('.', 1)[0] for x in all_ if x.endswith(('.pdf', '.html', '.htm', '.json'))}; good, typed = [], []
    for p in all_:
        b = os.path.basename(p)
        if b in ('people.json', 'public.json', 'verdict.json') or not re.search(r'\.(txt|html?|md)$', b): continue
        raw = open(p, errors='ignore').read(); ok = b.endswith(('html', 'htm')) or '\f' in raw or b in ('filings.txt', 'ar.txt') or b.rsplit('.', 1)[0] in base
        (good if ok else typed).append(flat(raw))
    done = set()
    for x in walk(json.load(open(pj))):
        q = flat(x['quote'])
        if (q, x['src']) in done or any(q in g for g in good) or not any(q in g for g in typed): continue
        done.add((q, x['src'])); size, o = original(x['src'])
        print(t, 'proved' if q in o else 'NOT FOUND', size, len(o), '|', x['quote'][:110], '|', x['src'][-60:], flush=True)
