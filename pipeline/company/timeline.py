"""The company's own filings, for its timeline (timeline.md).
python3 -I pipeline/company/timeline.py list T          the filings that could matter, oldest first, one line each
python3 -I pipeline/company/timeline.py open T N [N..]  saves those filings in data/next/timeline/T/docs and prints their first pages (the whole text is in the saved file: search it there)"""
import json, re, sys, os, io, subprocess, zipfile, datetime as dt
cmd, T, rest = sys.argv[1], sys.argv[2], sys.argv[3:]; D = f'data/next/timeline/{T}/'
NOISE = re.compile(r'loss of share|duplicate share|trading window|newspaper|analyst|investor meet|con\. call|esop|esos|esps|certificate under sebi|insider trading|reg\.13|takeover regulations|sast|voting pattern|book closure|record date|dividend|financial result|limited review|annual general|agm|monitoring agency|deviation|related party|compliance (report|officer)|company secretary|credit rating|code of conduct|postal ballot|shareholders meeting|court convened|integrated filing|investor presentation|redemption|interest payment|scrutinizer|statement of investor|corporate governance|shareholding|investor complaint|disclosure of events$|trading plan', re.I)
DULL = re.compile(r'investor (meet|present|conf)|earnings (call|release)|quarter(ly)? (ended|results)|unaudited|audited|results? (for|presentation)|(q[1-4]|h[12]|9m) ?fy|trading window|loss of share|duplicate|newspaper|conference call|allotment of \d[\d,]* (equity )?shares|(stock|employee) option|esop|record date|book closure|annual report|secretarial|sustainability report|reg(ulation)?\.? ?(74|40|7\(3\)|29|31|32|44)\b|interest (and|or|on)|commercial paper|non.convertible debenture|\bncds?\b|credit rating|transcript|audio|recording|general meeting|postal|scrutini|investor day|award|certif', re.I)
# in a very long list, what never changes a company: clients won, rankings, meetings of bondholders, junior posts
MORE = re.compile(r"\bselects?\b|\bchooses?\b|\bleaders? in\b|recogni[sz]ed|named (a|an|as|among|one)|positioned|ranked|top employer|superbrand|brand|regulation 5\d\b|payment of|executive director of the company|independent director|nominee director|additional director|government director|chief (human|information|marketing|risk|technology|vigilance)|vice president|senior management|extends?\b|expands? (its )?(relationship|partnership)|partners? (with|to)|collaborat|\bmou\b|memorandum of|bags?\b|wins?\b|secures?|awarded|order (worth|from|of|for)|maintains|delivers|quarter|q[1-4]\b|csr|scholarship|campaign|marathon|hackathon|survey|study\b|report\b|helps?\b|powers?\b.*(transform|digital)|clarification|volume|loan agreement|expert|webinar|festiv|celebrat|interest rate|base rate|mclr|launch(es)? (new )?(offer|scheme|app|feature)|sales (figure|volume|number)|monthly|production (figure|number)|\b(january|february|march|april|may|june|july|august|september|october|november|december) 20\d\d (sales|production)", re.I)
KEEP = re.compile(r'acqui|merg|amalg|demerg|subsidiar.*(sale|sell|stake)|stake|divest|takeover|control|ceo\b|chief executive|managing director|chairm|chairperson|buy.?back|qualified institution|\bqip\b|rights issue|ipo\b|public (offer|issue)|name change|change (of|in) name|commission|plant|fraud|default|moratorium|insolv|largest|first', re.I)
def rows():
    r = list(every())
    if sum(min(len(s), 190) + 20 for _, _, _, s, _ in r) > 45000: r = [x for x in r if KEEP.search(f'{x[2]} {x[3]}') or not MORE.search(f'{x[2]} {x[3]}')]
    return r
def every():
    seen = set()
    for n, x in enumerate(json.load(open(f'data/next/people/{T}/news.json'))):
        d = (x.get('desc') or '').strip(); s = re.sub(r'\s+', ' ', x.get('attchmntText') or '').strip()
        s = re.sub(r"^.{3,90}? has (informed|submitted to|intimated) (to )?the exchange[,:]? ?(that|about|regarding|a copy of)? ?", '', s, flags=re.I)
        s = re.sub(r'(a )?(press|media|news) release dated [A-Z][a-z]+ \d+, ?\d{4},? ?(titled|entitled|regarding|,)*', '', s, flags=re.I).strip(' ".')
        day = dt.datetime.strptime(x['an_dt'][:11], '%d-%b-%Y').date()
        if NOISE.search(d) or DULL.search(s): continue
        key = re.sub(r'\W', '', s.lower())[:90]
        if key and (key in seen): continue
        seen.add(key); yield n, day, d, s, x.get('attchmntFile') or ''
def fetch(url):
    b = subprocess.run(['curl', '-s', '-m', '90', '--max-filesize', '60000000', '-A', 'vaada/0.1', url], capture_output=True).stdout
    if b[:2] == b'PK':
        z = zipfile.ZipFile(io.BytesIO(b)); p = [i for i in z.infolist() if i.filename.lower().endswith('.pdf') and i.file_size < 8e7]
        b = z.read(p[0]) if p else b''
    return b if b[:4] == b'%PDF' else None
if cmd == 'list':
    r = sorted(rows(), key=lambda a: a[1]); print(f'{T}: {len(r)} filings')
    for n, day, d, s, _ in r: print(f'{n} {day} {"" if re.match("(general )?updates?$|press release", d, re.I) else d + ": "}{s[:190]}')
    print('\nCORPORATE ACTIONS')
    for a in json.load(open(D + 'actions.json')):
        if re.search(r'bonus|split|right|buy|merg|arr?ang|capital|consol|scheme|spin|sub-?div', a['subject'], re.I): print(a['exDate'], a['subject'])
else:
    os.makedirs(D + 'docs', exist_ok=True); news = json.load(open(f'data/next/people/{T}/news.json'))
    for n in map(int, rest):
        x = news[n]; url = x.get('attchmntFile') or ''; f = f'{D}docs/{n}'
        print(f'\n===== {n} {x["an_dt"][:11]} {url}\nEXCHANGE SAYS: {re.sub(chr(10), " ", x.get("attchmntText") or "")[:500]}')
        if not os.path.exists(f + '.txt'):  # the text is kept, the document is not: the disk is small and the link stays
            b = fetch(url) if url.startswith('http') else None
            if not b: print('(the document does not open: quote only what the exchange says)'); continue
            t = subprocess.run(['pdftotext', '-layout', '-l', '400', '-', '-'], input=b, capture_output=True).stdout.decode('utf8', 'ignore'); open(f + '.txt', 'w').write(t)
        t = open(f + '.txt').read()
        t = re.sub(r'[ \t]+', ' ', re.sub(r'\n\s*\n+', '\n', t)).strip(); print(t[:5000] if len(t) > 150 else '(a scanned picture: quote only what the exchange says)')
