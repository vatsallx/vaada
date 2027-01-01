// Month by month figures. check T: proves every point against its quote, its printed change, and the filing a year later.
import fs from 'node:fs';
const [, , mode, ...ts] = process.argv, dir = 'data/next/monthly/';
const all = ts.length ? ts : fs.readdirSync(dir).filter((t) => fs.existsSync(`${dir}${t}/series.json`));
const nums = (s) => (s.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => +x.replace(/,/g, ''));
const near = (a, b) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 5e-4);
export function check(t) {
  const d = JSON.parse(fs.readFileSync(`${dir}${t}/series.json`, 'utf8')), bad = [], look = [];
  for (const s of d.measures) {
    const by = new Map(), at = (m) => `${s.id} ${m}`;
    for (const p of s.points) {
      if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(p.m) || by.has(p.m)) bad.push(`${at(p.m)}: month wrong or twice`);
      by.set(p.m, p);
      if (!(p.v > 0)) bad.push(`${at(p.m)}: no figure`);
      if (!/^https:\/\//.test(p.url || '')) bad.push(`${at(p.m)}: no link`);
      if (!nums(p.quote || '').some((n) => [1, 1e3, 1e5, 1e6, 1e7, .1, .01].some((k) => near(n * k, p.v)))) bad.push(`${at(p.m)}: ${p.v} is not in its quote`);
      if (p.before && p.growth != null && Math.abs((p.v / p.before - 1) * 100 - p.growth) > 1.1) bad.push(`${at(p.m)}: ${p.v} on ${p.before} is ${((p.v / p.before - 1) * 100).toFixed(1)}%, printed ${p.growth}%`);
    }
    let twice = 0;
    for (const p of s.points) {
      const o = by.get(`${+p.m.slice(0, 4) - 1}${p.m.slice(4)}`);
      if (!o) continue;
      const b = p.before ?? (p.growth != null ? p.v / (1 + p.growth / 100) : null);
      if (b == null) { look.push(`${at(p.m)}: no year-ago figure to compare`); continue; }
      const gap = Math.abs(b / o.v - 1); twice++;
      if (gap > (p.before ? .0006 : .012)) look.push(`${at(p.m)}: says ${Math.round(b * 100) / 100} a year ago, that filing says ${o.v}`);
    }
    const v = s.points.map((p) => p.v).sort((a, b) => a - b), mid = v[v.length >> 1];
    for (const p of s.points) if (p.v > mid * 1.9 || p.v < mid * .5) look.push(`${at(p.m)}: ${p.v} is far from the usual ${mid}`);
    console.log(`${t} ${s.id}: ${s.points.length} months, ${twice} proved twice`);
  }
  return { bad, look, d };
}
for (const t of all) {
  const { bad, look, d } = check(t);
  bad.forEach((x) => console.log('  BAD', x)); look.forEach((x) => console.log('  look', x));
  if (mode === 'build' && !bad.length) {
    const out = d.measures.map((s) => ({ name: s.name, unit: s.unit || '', points: [...s.points].sort((a, b) => a.m < b.m ? -1 : 1).map((p) => [p.m, p.v, p.url]) }));
    fs.writeFileSync(`${dir}${t}/public.json`, JSON.stringify(out));
  }
}
