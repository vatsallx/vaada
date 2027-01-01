// Which row of a company's own tables is which measure. Written once per company; every later quarter then fills itself in with no reading at all.
// row: the label in a table; block: the heading it sits under; yearly: a yearly line rather than a quarterly one.
const Q = /^Quick commerce$/i;
export const MAPS = {
  ETERNAL: {
    order_value: { row: /^NOV$/, block: Q, note: "Blinkit" }, orders: { row: /^Orders$/, block: Q, note: "Blinkit" }, customers: { row: /^Average monthly transacting customers$/, block: Q, note: "Blinkit" },
    aov: { row: /^Net average order value/, block: Q, note: "Blinkit" }, stores: { row: /^Stores at the end of the period/, block: Q, note: "Blinkit" }, store_sales: { row: /^Average NOV per day, per store/, block: Q, note: "Blinkit" },
  },
  INFY: {
    staff: { row: /^Total employees$/ }, attrition: { row: /^Voluntary Attrition/ }, utilisation: { row: /^Excluding trainees$/, note: "Without trainees" }, big_clients: { row: /^100 Million dollar/ }, top10: { row: /^Top 10 clients$/ },
  },
  // chart: the title above a drawn chart; min and max tell apart two brands drawn under one title; fill: quarters not drawn may come from the reader
  JUBLFOOD: {
    stores: { chart: /net store addition|^Stores$/, min: 1500, fill: true, note: "Domino's India" }, sssg: { chart: /LFL Growth/, doc: /^PQ(2FY26|4FY25)$/, fill: true, note: "Domino's India" },
    ads: { chart: /Mature Store ADS/, doc: /^PQ3FY26$/, note: "Domino's India" }, delivery_share: { chart: /Delivery Channel Mix/, fill: true, note: "Domino's India" },
  },
  BAJFINANCE: {
    credit_cost: { row: /^Loan loss to avg\. AUF$/, doc: /^PQ2FY27$/, yearly: true, loose: true }, roa: { row: /^Return on assets$/, doc: /^PQ2FY27$/, yearly: true, loose: true }, capital: { row: /^CRAR \(standalone\)$/, doc: /^PQ2FY27$/, yearly: true, loose: true },
  },
};
// whole-of-100 splits lifted from the same tables
export const MIXES = { INFY: [{ id: "region", rows: /^(North America|Europe|Rest of the world|India)$/i, section: /Client Geography/ }] };
