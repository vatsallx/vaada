// The public copy of a company's numbers: the last eight periods, which is all the page shows.
export const short = (n) => ({ source: n.source, basis: n.basis, fetched: n.fetched, tables: Object.values(n.tables).map((t) => ({ title: t.title, periods: t.periods.slice(-8), rows: t.rows.map((r) => ({ name: r.name, values: r.values.slice(-8) })) })) });
