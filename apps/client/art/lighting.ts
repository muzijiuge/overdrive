import { clamp, type Obj, type XY } from "../../../packages/map-data";
import { cars } from "../../../packages/game-data";
import type { Actor } from "../../../packages/protocol";
import { canvas, type Pen, squash } from "./base";
import { address } from "./elevations";
import { lengthOf, lamps, reach, type Bounce } from "./occlusion";
import { texture } from "./blocks";

export function daylight(hour: number, rain: boolean) {
  const az = ((hour - 12) * Math.PI) / 12;
  const altitude = Math.cos(az);
  const night = clamp((0.19 - altitude) * 2.97),
    amber = clamp(1 - Math.abs(altitude - 0.12) * 3.4);
  const elongation = 0.42 + 1.05 * (1 - clamp(altitude));
  return {
    night,
    amber,
    wet: rain,
    dx: Math.sin(az) * elongation,
    dy: 0.24 + 0.37 * clamp(altitude),
    hour,
  };
}
export type Sky = ReturnType<typeof daylight>;
const halos = new Map<string, HTMLCanvasElement>();
export function pool(
  c: Pen,
  x: number,
  y: number,
  r: number,
  col: string,
  strength: number,
  ratio = 0.8,
) {
  if (strength < 0.01) return;
  c.save();
  c.globalCompositeOperation = "lighter";
  halo(c, x, y, r, col, c.globalAlpha * clamp(strength), ratio);
  c.restore();
}

// The caller owns the additive pass. Set absolute opacity for each light
// so neighbouring lights never inherit the previous light's intensity.
function halo(
  c: Pen,
  x: number,
  y: number,
  r: number,
  col: string,
  alpha: number,
  ratio = 0.8,
) {
  let tex = halos.get(col);
  if (!tex) {
    const g = canvas(96, 96),
      grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, col);
    grad.addColorStop(0.35, col + "83");
    grad.addColorStop(0.72, col + "1c");
    grad.addColorStop(1, col + "00");
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    tex = g.canvas;
    halos.set(col, tex);
  }
  c.globalAlpha = alpha;
  c.drawImage(tex, x - r, y - r * ratio, r * 2, r * 2 * ratio);
}
export function shadow(c: Pen, o: Obj, s: Sky, block: boolean, low: boolean) {
  const w = o.w / 2,
    d = o.d / 2,
    dx = clamp(o.h * s.dx, -16, 16),
    dy = o.h * s.dy;
  c.save();
  c.translate(o.x, o.y);
  c.fillStyle = "#090f27";
  c.globalAlpha = (s.wet ? 0.16 : 0.28) * (1 - s.night * 0.65);
  if (block) {
    // One convex footprint, including the connecting edges of the projected roof.
    c.save();
    c.scale(Math.sign(dx) || 1, 1);
    let u = Math.abs(dx);
    c.beginPath();
    c.moveTo(-w, -d);
    c.lineTo(w, -d);
    c.lineTo(w + u, dy - d);
    c.lineTo(w + u, dy + d);
    c.lineTo(u - w, dy + d);
    c.lineTo(-w, d);
    c.closePath();
    c.fill();
    c.restore();
    c.globalAlpha = 0.28;
    c.fillRect(-w - 0.24, -d - 0.12, o.w + 0.48, o.d + 0.58);
  } else if (o.type !== "rail") {
    if (!low) {
      c.strokeStyle = "#0a1124";
      c.lineWidth = Math.min(o.w, 0.5);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(dx, dy);
      c.stroke();
      if (o.type === "tree" || o.type === "palm") {
        c.beginPath();
        c.ellipse(dx * 0.85, dy * 0.85, 2.2, 1.63, 0.18, 0, Math.PI * 2);
        c.fill();
      } else c.fillRect(dx - w, dy - Math.min(d, 0.5), o.w, Math.min(1, o.d));
    }
    c.globalAlpha = 0.41;
    c.beginPath();
    c.ellipse(
      0,
      0.09,
      Math.max(0.42, w + 0.23),
      Math.max(0.27, d + 0.16),
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  c.restore();
}
// Keep the two local footprints independent of the current camera transform.
const footprints = new Map<number, { outer: Path2D; inner: Path2D }>();
function footprint(id: number) {
  const cached = footprints.get(id);
  if (cached) return cached;
  const half = lengthOf(id) * 0.5,
    width = (cars[id] || cars[1]).width * 0.5;
  const outer = new Path2D(),
    inner = new Path2D();
  outer.roundRect(
    -half - 0.12,
    -width - 0.14,
    2 * half + 0.24,
    2 * width + 0.28,
    0.42,
  );
  inner.roundRect(-half, -width, half * 2, width * 2, 0.32);
  const pair = { outer, inner };
  footprints.set(id, pair);
  return pair;
}
export function carShadow(c: Pen, o: Actor, sky: Sky, lights: XY[]) {
  let dx = sky.dx * 0.65,
    dy = sky.dy * 0.65,
    bright = 0.34;
  if (sky.night > 0.12) {
    let best = 76;
    for (let l of lights) {
      let x = o.x - l.x,
        y = o.y - l.y,
        d = x * x + y * y;
      if (d >= best) continue;
      best = d;
      let k = (1 - d / 76) * sky.night;
      dx = dx * (1 - k) + x * 0.19 * k;
      dy = dy * (1 - k) + y * 0.19 * k;
      bright = 0.34 + 0.29 * k;
    }
  }
  const { outer, inner } = footprint(o.car);
  c.save();
  c.translate(o.x + dx, o.y + dy);
  c.rotate(o.a);
  c.fillStyle = "#060a1a";
  c.globalAlpha = bright;
  c.fill(outer);
  c.restore();
  c.save();
  c.translate(o.x, o.y);
  c.rotate(o.a);
  c.globalAlpha = 0.71;
  c.fillStyle = "#050a1b";
  c.fill(inner);
  c.restore();
}
export function gradeGround(c: Pen, w: number, h: number, s: Sky) {
  c.save();
  c.resetTransform();
  c.fillStyle = "#091433";
  c.globalAlpha = 0.39 * s.night + (s.wet ? 0.07 : 0);
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#ff9157";
  c.globalAlpha = 0.17 * s.amber;
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#ffedb2";
  c.globalAlpha = 0.088 * (1 - s.night);
  c.fillRect(0, 0, w, h);
  c.restore();
}
const mirrors = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
// Project the base of a facade onto the wet ground. Displace only the scanlines.
export function reflection(c: Pen, o: Obj, a: number, sky: Sky, t: number) {
  if (!sky.wet) return;
  const sin = Math.sin(a),
    cos = Math.cos(a),
    face = texture(o, 1, sky.night > 0.18 + (address(o) % 50) * 0.008),
    H = face.height,
    W = face.width;
  if (Math.abs(cos) < 0.08) return;
  const span = Math.min(72, H);
  c.save();
  c.translate(
    ((-Math.sign(cos) * o.d) / 2) * sin,
    Math.abs(cos) * o.d * 0.5 * squash,
  );
  c.transform(cos, sin * squash, 0, 1, 0, 0);
  c.globalCompositeOperation = "lighter";
  let mirror = mirrors.get(face);
  if (!mirror) {
    const strip = canvas(W + 6, span);
    strip.imageSmoothingEnabled = false;
    for (let j = 0; j < span; j += 2) {
      const u = j / span,
        wave = Math.sin(j * 38.3 + o.x * 2.15);
      strip.globalAlpha = (1 - u * 0.76) * (0.7 + 0.3 * wave);
      strip.drawImage(
        face,
        0,
        H - 2 - j,
        W,
        2,
        3 + Math.round(u * 2.2 * wave),
        j,
        W,
        2,
      );
    }
    mirror = strip.canvas;
    mirrors.set(face, mirror);
  }
  c.globalAlpha = 0.13 + sky.night * 0.18;
  const w = (o.w * (W + 6)) / W;
  for (let j = 0; j < span; j += 12) {
    const rows = Math.min(12, span - j);
    const shift = 0.06 * Math.sin(j * 1.8 + t * 3);
    c.drawImage(
      mirror,
      0,
      j,
      W + 6,
      rows,
      -w * 0.5 + shift,
      j * 0.084,
      w,
      rows * 0.084,
    );
  }
  c.restore();
}
export function glitter(
  c: Pen,
  o: Obj,
  color: string,
  strength: number,
  time: number,
  water = false,
) {
  c.save();
  c.fillStyle = color;
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 29; i++) {
    const wobble = Math.sin(i * 23 + o.x * 4 + time * 2.3),
      width = 0.14 + (0.34 + 0.75 * Math.abs(wobble)) * (i % 3 ? 1 : 1.54);
    c.globalAlpha = strength * (1 - i / 32) * (0.75 + 0.24 * wobble);
    c.fillRect(
      -width * 0.5 + wobble * 0.24,
      0.19 + i * (water ? 0.28 : 0.175),
      width,
      i % 5 ? 0.1 : 0.18,
    );
  }
  c.restore();
}
const cones = new Map<string, HTMLCanvasElement>();
function cone(col: string, flash: boolean) {
  const key = col + Number(flash);
  if (cones.has(key)) return cones.get(key)!;
  const length = flash ? 14 : 9.6;
  const c = canvas(168, 102);
  c.translate(0, 51);
  c.scale(168 / length, 168 / length);
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const reach = length * (1 - i * 0.035),
      band = 0.96 - i * 0.16;
    const g = c.createLinearGradient(0, 0, reach, 0);
    g.addColorStop(0, col + "bc");
    g.addColorStop(0.34, col + "88");
    g.addColorStop(0.83, col + "1b");
    g.addColorStop(1, col + "00");
    c.fillStyle = g;
    c.globalAlpha = 0.275;
    c.beginPath();
    c.moveTo(0, -0.35 * band);
    c.lineTo(reach, -reach * 0.29 * band);
    c.lineTo(reach, reach * 0.29 * band);
    c.lineTo(0, 0.35 * band);
    c.fill();
  }
  cones.set(key, c.canvas);
  return c.canvas;
}
export function beams(
  c: Pen,
  o: Actor,
  s: Sky,
  blocks: Obj[],
  traffic: Actor[],
  light: Map<Obj, Bounce[]>,
  low: boolean,
) {
  const flash = !!(o.keys & 64),
    a = flash ? 0.95 : 0.48 * s.night + (s.wet ? 0.1 : 0);
  const half = lengthOf(o.car) / 2;
  c.save();
  c.globalCompositeOperation = "lighter";
  if (o.m[5])
    halo(c, 0, 0, 3, o.m[5] === 1 ? "#14edea" : "#ff26c3", 0.53, 0.67);
  for (let side of [-1, 1]) {
    if (o.keys & 2 || 0.43 * s.night >= 0.01)
      halo(
        c,
        -half,
        side * 0.65,
        o.keys & 2 ? 2.1 : 1.15,
        "#f62542",
        o.keys & 2 ? 0.77 : 0.43 * s.night,
      );
    if (!a) continue;
    const col = lamps[o.m[4]];
    c.save();
    c.translate(half - 0.14, 0.64 * side);
    c.rotate(side * 0.068);
    // Graduated fringe with a hot central strip, kept at the art-pixel grid.
    const length = flash ? 14 : 9.6;
    const range = (length * 102) / 168;
    c.globalAlpha = Math.min(1, a * 1.055);
    const cut = low ? length : reach(o, side, blocks, traffic, light, a);
    c.drawImage(
      cone(col, flash),
      0,
      0,
      (168 * cut) / length,
      102,
      0,
      -range / 2,
      cut,
      range,
    );
    if (a * 0.47 >= 0.01)
      halo(
        c,
        Math.min(1.1, cut * 0.5),
        0,
        Math.min(2, cut),
        col,
        a * 0.47,
        0.42,
      );
    c.restore();
  }
  c.restore();
}

export function vehicleLights(
  c: Pen,
  o: Actor,
  angle: number,
  night: number,
  tick: number,
) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const edge = lengthOf(o.car) / 2 - 0.12;
  const front = o.keys & 64 ? 1 : 0.38 * night;
  const light = (
    x: number,
    y: number,
    radius: number,
    color: string,
    opacity: number,
  ) =>
    halo(
      c,
      x * cos - y * sin,
      (x * sin + y * cos) * squash - 0.53,
      radius,
      color,
      opacity,
    );
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let side of [-1, 1]) {
    if (front >= 0.01) light(edge, side * 0.65, 1, lamps[o.m[4]], front);
    light(-edge, side * 0.61, o.keys & 2 ? 1.25 : 0.56, "#ff1537", 0.72);
    if ((o.hazard || o.keys & (side === -1 ? 512 : 1024)) && tick % 36 < 18)
      for (const end of [-edge, edge])
        light(end, 0.81 * side, 1.2, "#ff8000", 0.96);
    if (o.siren)
      halo(
        c,
        0,
        -1.4,
        2.35,
        (tick + Number(o.id.slice(1) || 0) * 5) % 22 > 10
          ? "#ff153d"
          : "#268aff",
        0.78,
      );
  }
  c.restore();
}
