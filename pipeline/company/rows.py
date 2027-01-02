"""python3 -I pipeline/company/rows.py [T ...]: a results filing prints each division's name again under sales, profit, assets and liabilities. Lists sales numbers that were read from the wrong block."""
import json, re, sys, glob, os
ROOT = os.path.abspath(__file__).rsplit("/pipeline/", 1)[0] + "/data/"
HEAD = [("sales", r"segment\s*(?:wise\s*)?(?:revenue|income|turnover|sales)|total revenue|revenue from|gross (?:revenue|sales)"), ("profit", r"segment\s*(?:wise\s*)?results?|profit.{0,30}before|\bebit"), ("assets", r"segment\s*assets|capital employed"), ("debts", r"segment\s*liabilit")]
T = sys.argv[1:] or json.load(open(ROOT + "next/ready.json")); flat = lambda s: re.sub(r"\s+", " ", s).strip(); n = 0; pages = {}
for t in T:
    f = f"{ROOT}next/view/{t}.json"
    if not os.path.exists(f): continue
    d = json.load(open(f)); ms = [(m.get("name"), m) for m in d.get("measures") or []]
    docs = {}
    for x in json.load(open(f"{ROOT}raw/{t}/docs.json")): docs[str(x.get("url"))] = str(x["id"])
    for name, m in ms:
        good, bad = 0, []
        for p in (m.get("points") or []) if isinstance(m, dict) else []:
            u, _, g = str(p.get("url") or "").partition("#page="); doc, pg, q = docs.get(u, ""), int(g) if g.isdigit() else 0, flat(str(p.get("quote") or ""))
            if not re.match(r"[FR]Q", doc) or not pg or len(q) < 12: continue
            if not re.search(r"sales|revenue|income|turnover|premium|rental", str(name) + str(m.get("unit")), re.I) or not re.search(r"crore|lakh|million|₹", str(m.get("unit") or "₹")) or re.search(r"margin|profit|ebit|asset", str(name) + str(m.get("note")), re.I): continue
            k = (t, doc)
            if k not in pages: 
                x = f"{ROOT}raw/{t}/{doc}.txt"; pages[k] = open(x).read().split("\f") if os.path.exists(x) else []
            if pg > len(pages[k]): continue
            L = pages[k][pg - 1].split("\n"); at = [i for i, l in enumerate(L) if q[:60] in flat(l)]
            if not at: continue
            n += 1; kinds = []
            for i in at:
                kind = None
                for j in range(i, -1, -1):
                    hit = [a for a, r in HEAD if re.search(r, L[j], re.I) and not (j == i)]
                    if hit: kind = hit[0]; break
                kinds.append(kind)
            if not all(k in ("profit", "assets", "debts") for k in kinds): good += 1
            else: bad.append(f"{t} | {name} | {p['period']}={p['value']} | {doc} p{pg} | under {kinds[0]} | {q[:90]}")
        if bad: print(*(bad if good else [bad[0] + f"   ... all {len(bad)} the same way"]), sep="\n")
print(n, "numbers from filings looked at")
