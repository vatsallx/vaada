"""Opens the filings whose one-line description says nothing ("General Updates") and keeps the legal ones.
python3 -I pipeline/company/late.py list | run [T ...] | retry [T ...] | wide [T ...] : writes data/next/people/_late/T.json"""
import json, re, sys, os, glob, subprocess, concurrent.futures as cf, datetime as dt
src = open('pipeline/company/people.py').read(); ns = {}
exec(src[src.index('GROUP ='):src.index('R = {k')], {}, ns)
KIND = re.compile(r'^(general updates|updates|disclosure of material issue|news verification|rumour verification.*)$', re.I)
LEGAL = re.compile(r'show cause|penalt|adjudicat|tribunal|high court|supreme court|district court|arbitra|income.tax (act|department|authorit)|assessment (order|year)|goods and services? tax|\bgst\b|customs|demand (order|notice)|order[- ]in[- ](original|appeal)|enforcement directorate|central bureau|\bCBI\b|\bSFIO\b|search and seizure|first information report|\bFIR\b|settlement order|\bNCLT\b|\bNCLAT\b|\bCCI\b|competition commission|\bSEBI\b.{0,40}(order|notice|warning)|pollution control board|warning letter|import alert|Form 483', re.I)
STRONG = re.compile(r'show cause|penalty|demand|tribunal|high court|supreme court|arbitra|order[- ]in[- ]|FIR\b|CBI|enforcement directorate|set aside|quash|warning letter|Form 483', re.I)
WIDE = re.compile(r'supreme court|high court|tribunal|enforcement directorate|directorate of (revenue|enforcement|gst|goods|civil)|section 67\b|INS-1|search and seizure|survey (action|proceeding|operation)|summons|refund of the entire|demand of (rs|₹|inr)|assessment order|rectification order|arbitra|penalt(y|ies) of|settlement (agreement|order)|insolvency|police|criminal|arrest|fraud|warning letter', re.I)
def items(t):
    for x in json.load(open(f'data/next/people/{t}/news.json')):
        d, txt = (x.get('desc') or '').strip(), re.sub(r'\s+', ' ', x.get('attchmntText') or '')
        s = f'{d} | {txt}'.lower(); day = dt.datetime.strptime(x['an_dt'][:11], '%d-%b-%Y').date()
        if day < dt.date(2024, 10, 1) or not KIND.match(d) or re.search(ns['SKIP'], s) or any(re.search(r, s) for r in ns['GROUP'].values()): continue
        says = re.sub(r'(has )?(informed|submitted to) the exchange (about|regarding)?|general updates?|updates?|limited|ltd\.?|the company', '', txt, flags=re.I)
        vague = len(says.split()) <= 8
        if (x.get('attchmntFile') or '').lower().endswith('.pdf') and (vague or LEGAL.search(txt)): yield str(day), x['attchmntFile'], txt
def read(job, secs='40', size='12000000', wide=False):
    day, url, txt = job
    try:
        b = subprocess.run(['curl', '-s', '-m', secs, '--max-filesize', size, '-A', 'vaada/0.1', url], capture_output=True).stdout
        if b[:4] != b'%PDF': return dict(day=day, url=url, bad='no pdf')
        s = subprocess.run(['pdftotext', '-layout', '-l', '5', '-', '-'], input=b, capture_output=True, timeout=40).stdout.decode('utf8', 'ignore')
    except Exception as e: return dict(day=day, url=url, bad=type(e).__name__)
    if len(s.split()) < 40: return dict(day=day, url=url, bad='scan')
    s = re.sub(r'regulation \d+.{0,120}?regulations,? 2015', ' ', re.sub(r'\s+', ' ', s), flags=re.I)
    if wide:  # one clear word is enough, once the headings of the exchange's form are taken out
        s = re.sub(r'(details of (the )?(violation|contravention|action|litigation)|in the case of litigation)[^.]{0,160}', ' ', s, flags=re.I)
        hits = [m.start() for m in WIDE.finditer(s)]
        return dict(day=day, url=url, wide=1, hits=len(hits), text=s[max(0, hits[0]-500):hits[0]+1500]) if hits else dict(day=day, url=url, none=2)
    hits = [m.start() for m in STRONG.finditer(s)]
    if len(hits) < 2 or not LEGAL.search(s): return dict(day=day, url=url, none=1)
    return dict(day=day, url=url, hits=len(hits), text=s[max(0, hits[0]-500):hits[0]+1800])
if __name__ == '__main__':
    T = sys.argv[2:] or sorted(f.split('/')[3] for f in glob.glob('data/next/people/*/news.json'))
    if sys.argv[1] == 'list':
        n = {t: len(list(items(t))) for t in T}; print(sum(n.values()), sorted(n.items(), key=lambda a: -a[1])[:12]); sys.exit()
    if sys.argv[1] == 'wide':  # second look at what the first pass threw out (none == 1)
        with cf.ThreadPoolExecutor(4) as ex:
            for t in T:
                o = f'data/next/people/_late/{t}.json'
                if not os.path.exists(o): continue
                r = json.load(open(o)); n = sum(x.get('none') == 1 for x in r)
                if not n: continue
                r = list(ex.map(lambda x: read((x['day'], x['url'], ''), '90', '60000000', True) if x.get('none') == 1 else x, r))
                json.dump(r, open(o, 'w'), ensure_ascii=False, indent=1); print(t, n, 'kept', sum('wide' in x for x in r), flush=True)
        sys.exit()
    if sys.argv[1] == 'retry':  # files that did not open the first time: slower and larger
        def again(x): return read((x['day'], x['url'], ''), '150', '80000000') if x.get('bad') not in (None, 'scan') else x
        with cf.ThreadPoolExecutor(3) as ex:
            for t in T:
                o = f'data/next/people/_late/{t}.json'
                if not os.path.exists(o): continue
                r = json.load(open(o)); n = sum(x.get('bad') not in (None, 'scan') for x in r)
                if not n: continue
                r = list(ex.map(again, r)); json.dump(r, open(o, 'w'), ensure_ascii=False, indent=1)
                print(t, 'retried', n, 'still bad', [x['url'] for x in r if x.get('bad') not in (None, 'scan')], flush=True)
        sys.exit()
    with cf.ThreadPoolExecutor(4) as ex:
        for t in T:
            o = f'data/next/people/_late/{t}.json'
            if os.path.exists(o): continue
            r = list(ex.map(read, items(t))); json.dump(r, open(o, 'w'), ensure_ascii=False, indent=1)
            print(t, len(r), 'legal', sum('text' in x for x in r), 'scan', sum(x.get('bad') == 'scan' for x in r), 'bad', sum(x.get('bad') not in (None, 'scan') for x in r), flush=True)
