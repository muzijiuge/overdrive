import { canvas, ink, type Pen } from "./base";
import type { Sky } from "./lighting";
import type { Obj } from "../../../packages/map-data";
const signs = new Map<string, HTMLCanvasElement>();
// The three waterfront businesses use the same two steel feet, with
// a different enamel emblem and a bank of three backlit speed marks.
function panel(type: string) {
  const old = signs.get(type);
  if (old) return old;
  const c = canvas(72, 36),
    { box: b } = ink(c);
  const mart = type === "mart",
    tune = type === "tune";
  const inkBlue = "#121a37",
    teal = mart ? "#47fbd4" : tune ? "#ff8951" : "#66cbff";
  const hi = "#fff1ba";
  for (const x of [17, 52]) {
    b(x, 18, 4, 18, inkBlue);
    b(x + 1, 19, 1, 17, "#93a7ae");
    b(x - 2, 34, 8, 2, inkBlue);
  }
  for (let j = 0; j < 3; j++) {
    const x = 6 + j * 6,
      y = 7 + j * 6;
    b(x - 2, y - 2, 60 - j * 6, 7, inkBlue);
    b(x, y, 55 - j * 6, 3, j === 1 ? hi : teal);
    b(x + 1, y, 57 - j * 6, 1, "#fffee3");
  }
  for (let y = -13; y <= 13; y++) {
    const r = Math.round(Math.sqrt(182 - y * y));
    b(42 - r, y + 14, 2 * r + 1, 1, inkBlue);
    if (Math.abs(y) < 12) {
      const x = Math.round(Math.sqrt(144 - y * y));
      b(42 - x, y + 14, 2 * x, 1, teal);
      b(44 - x, y + 14, 2 * x - 4, 1, "#193656");
    }
  }
  const star = mart
    ? [
        "    #    ",
        "    #    ",
        "   ###   ",
        "#########",
        " ####### ",
        "  #####  ",
        "  ## ##  ",
        " ##   ## ",
        " #     # ",
      ]
    : tune
      ? [
          " ##   ## ",
          " ##   ## ",
          " ### ### ",
          "  #####  ",
          "   ###   ",
          "   ###   ",
          "   ###   ",
          "  #####  ",
          "  ## ##  ",
        ]
      : [
          "  #####  ",
          " #     # ",
          "#   #   #",
          "#  ###  #",
          "#########",
          " # ### # ",
          " #  #  # ",
          "  # # #  ",
          "   ###   ",
        ];
  star.forEach((row, y) =>
    [...row].forEach((s, x) => {
      if (s === "#")
        b(33 + x * 2, 5 + y * 2, 2, 2, y < 4 ? "#fff8d2" : "#ffbc58");
    }),
  );
  signs.set(type, c.canvas);
  return c.canvas;
}
export function frontageDetails(
  c: Pen,
  o: Obj,
  a: number,
  s: number,
  sq: number,
  H: number,
  sky: Sky,
) {
  if (a < 0.16) return;
  const d = o.d * 0.5;
  if (o.type === "mart" || o.type === "dealer" || o.type === "tune") {
    c.save();
    const x = -1.35,
      y = d - 1.1;
    c.translate(x * a - y * s, (x * s + y * a) * sq - H);
    c.transform(a, s * sq, 0, 1, 0, 0);
    c.fillStyle = "#0e183388";
    c.fillRect(-2, 0.02, 4.4, 0.14);
    c.drawImage(panel(o.type), -3.6, -3.6, 7.2, 3.6);
    if (sky.night > 0.05) {
      const halo = c.createRadialGradient(0.6, -2.15, 0, 0.6, -2.15, 2.85);
      // Fade the stops together. Switching the additive gradient from opaque
      // to fractional globalAlpha can stall the GPU on the first dawn frame.
      halo.addColorStop(0, `rgba(255,199,74,${(102 * sky.night) / 255})`);
      halo.addColorStop(0.55, `rgba(84,212,229,${(48 * sky.night) / 255})`);
      halo.addColorStop(1, "#52ebcd00");
      c.globalCompositeOperation = "lighter";
      c.fillStyle = halo;
      c.fillRect(-3, -5.3, 7, 6.5);
    }
    c.restore();
  }
  if (o.type !== "shop" || ![0, 2, 4, 5, 7, 8].includes(o.n)) return;
  // Canvas awnings project over the sidewalk and fold down at their front edge.
  const width = o.n === 4 ? 4.2 : o.w - 0.78;
  const color = [
    "#248a85",
    "",
    "#655787",
    "",
    "#4d75a1",
    "#257789",
    "",
    "#357261",
    "#b7793e",
  ][o.n];
  c.save();
  c.translate(-s * d, a * d * sq - 2.56);
  c.save();
  c.transform(a, s * sq, -s, a * sq + 0.27, 0, 0);
  const n = Math.ceil(width / 0.47);
  c.fillStyle = "#141b32";
  c.fillRect(-width / 2 - 0.08, 0, width + 0.16, 1.03);
  for (let i = 0; i < n; i++) {
    c.fillStyle = i % 2 ? "#eed5ae" : color;
    c.fillRect(-width / 2 + (i * width) / n, 0, width / n + 0.01, 0.95);
  }
  c.restore();
  c.translate(-s, a * sq + 0.27);
  c.transform(a, s * sq, 0, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    c.fillStyle = i % 2 ? "#c6a89b" : color;
    c.fillRect(-width / 2 + (i * width) / n, 0, width / n, 0.24);
  }
  c.restore();
}
