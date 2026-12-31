// The share card: the headline result as a 16:9 picture, drawn at twice the size so it stays sharp.
const W = 1200, H = 675, PAD = 72;
const FONT = 'system-ui, -apple-system, "SF Pro Display", "Helvetica Neue", Helvetica, Arial, sans-serif';
const INK = "#f5f5f7", GREY = "#8e8e93", DIM = "#3a3a3c", RED = "#ff453a", BG = "#0a0a0b";
const FILL = { kept: INK, missed: RED, dropped: GREY, pending: DIM };
const ORDER = ["kept", "missed", "dropped", "pending"];
const month = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" });

export async function drawCard(d) {
  const c = document.createElement("canvas");
  c.width = W * 2; c.height = H * 2;
  const g = c.getContext("2d");
  g.scale(2, 2);
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  g.textBaseline = "alphabetic";
  const text = (s, x, y, size, weight, colour, spacing = 0) => {
    g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = colour; g.letterSpacing = `${spacing * size}px`;
    g.fillText(s, x, y);
    return g.measureText(s).width;
  };

  text("Vaada", PAD, PAD + 22, 26, 600, INK, -0.01);
  g.textAlign = "right"; text(d.ticker, W - PAD, PAD + 22, 26, 600, GREY, -0.01); g.textAlign = "left";

  text(d.company, PAD, 250, 40, 500, GREY, -0.02);

  // the number, sized down only if a long count would run off the card
  let size = 232;
  const parts = d.due ? [[String(d.counts.kept), INK], [" of ", "#48484a"], [String(d.due), INK], [" kept", GREY]] : [[String(d.counts.pending), INK], [" pending", GREY]];
  const width = () => { g.font = `600 ${size}px ${FONT}`; g.letterSpacing = `${-0.045 * size}px`; return parts.reduce((w, [s]) => w + g.measureText(s).width, 0); };
  while (width() > W - PAD * 2 && size > 120) size -= 6;
  let x = PAD - size * 0.03;
  for (const [s, colour] of parts) x += text(s, x, 250 + size * 0.9, size, 600, colour, -0.045);

  // the bar
  const live = ORDER.filter((s) => d.counts[s]);
  const total = live.reduce((n, s) => n + d.counts[s], 0);
  const gap = 5, barY = 512, barH = 12, room = W - PAD * 2 - gap * (live.length - 1);
  let bx = PAD;
  for (const s of live) {
    const w = (room * d.counts[s]) / total;
    g.fillStyle = FILL[s]; g.beginPath(); g.roundRect(bx, barY, w, barH, 6); g.fill();
    bx += w + gap;
  }

  // the counts, and where they come from
  let tx = PAD;
  for (const s of live) {
    tx += text(String(d.counts[s]), tx, 575, 24, 600, s === "missed" ? RED : INK) + 8;
    tx += text(s, tx, 575, 24, 400, GREY) + 30;
  }
  g.textAlign = "right";
  text(`${d.callCount} earnings calls, ${month(d.callDates[0])} to ${month(d.callDates.at(-1))}`, W - PAD, 575, 24, 400, GREY);
  g.textAlign = "left";

  return new Promise((done) => c.toBlob(done, "image/png"));
}
