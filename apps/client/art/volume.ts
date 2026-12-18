import { canvas, lift, squash } from "./base";
import type { Stack } from "./stack";
import { geometry } from "./geometry";

// Reuse the coverage scratchpad across synchronous projections.
const coverage = new Uint32Array(116 * 116);
let scratch: ImageData | undefined;
type Plane = { front: number; back: number; left: number; right: number };
const packed = new WeakMap<
  HTMLCanvasElement,
  { base: Uint32Array; planes: Plane[] }
>();
// Tight per-plane bounds are computed once per paint sheet. In particular,
// only a fraction of the chassis footprint is occupied by glass and roof.
function prepare(
  sheet: HTMLCanvasElement,
  count: number,
  scale: number,
  cross: number,
) {
  const source = new Uint32Array(
    sheet.getContext("2d")!.getImageData(0, 0, sheet.width, sheet.height).data
      .buffer,
  );
  const stride = sheet.width,
    w = stride / count,
    h = sheet.height;
  // Store each horizontal plane contiguously, in scanline order.
  const base = new Uint32Array(source.length);
  const planes = Array.from({ length: count }, (_, z) => {
    let x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0;
    for (let y = 0; y < h; y++) {
      const from = y * stride + z * w,
        to = (z * h + y) * w;
      for (let x = 0; x < w; x++) {
        const color = source[from + x];
        base[to + x] = color;
        if (color) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x + 1);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y + 1);
        }
      }
    }
    return {
      back: (y0 - h / 2) * scale,
      front: (y1 - h / 2) * scale,
      left: (x0 - w / 2) * cross,
      right: (x1 - w / 2) * cross,
    };
  });
  const data = { base, planes };
  packed.set(sheet, data);
  return data;
}
const tone = (r: number, g: number, b: number) =>
  (255 << 24) |
  (Math.min(255, b) << 16) |
  (Math.min(255, g) << 8) |
  Math.min(255, r);
const rims = [
  [202, 205, 221],
  [255, 185, 82],
  [89, 228, 217],
];
export type Pose = {
  wheel: number;
  steer: number;
  roll: number;
  pitch?: number;
  lit: number;
};
export const neutral: Pose = { wheel: 0, steer: 0, roll: 0, lit: 0 };
export function project(
  stack: Stack,
  car: number,
  paint: number[],
  angle: number,
  pose: Pose,
  destination?: HTMLCanvasElement,
) {
  const { sheet, count, scale, cross = scale, rise = scale } = stack;
  const { base, planes } =
    packed.get(sheet) ?? prepare(sheet, count, scale, cross);
  const g = destination?.getContext("2d") ?? canvas(116, 116),
    img = (scratch ??= g.createImageData(116, 116)),
    out = new Uint32Array(img.data.buffer);
  out.fill(0);
  // Keep DOM property access out of the per-texel loop.
  const stride = sheet.width,
    w = stride / count,
    h = sheet.height,
    half = w * cross * 0.5,
    long = h * scale * 0.5;
  const sin = Math.sin(angle),
    cos = Math.cos(angle),
    limitY =
      Math.ceil((Math.abs(sin) * long + Math.abs(cos) * (half + 0.16)) * 14) +
      2;
  const { rear, front, radius: R } = geometry[car],
    steer = pose.steer * 0.15;
  const rim = rims[paint[1]],
    spokes = paint[1] === 0 ? 5 : paint[1] === 1 ? 6 : 8;
  const tx = Math.cos(steer),
    ty = Math.sin(steer),
    rimAngle = (pose.wheel * Math.PI) / 8;
  // Suspension pitch shears the vertical projection of the upper body
  // around both axles. The wheels stay in contact with the road.
  const t = (pose.pitch ?? 0) * 0.055;
  const box = {
    front: long,
    back: -long,
    right: half + 0.16,
    left: -half - 0.16,
  };
  // Inverse sample each horizontal plane about a symmetric pivot. Wheels share its depth order.
  // Opaque stack. Traversing from the roof down means the first nonempty
  // texel wins and hidden inner surfaces never need material shading.
  for (let z = count - 1; z >= 0; z--) {
    const planeOffset = z * w * h,
      height = (z + 0.5) * rise,
      zoff = height * 14 * lift,
      phase = z / (count - 1);
    const tilt = pose.roll * phase * phase * 0.76;
    const centerX = 58 - sin * tilt,
      centerY = 65 - zoff + cos * tilt * squash;
    const start = Math.max(0, Math.floor(centerY - limitY * squash) - 2),
      stop = Math.min(116, Math.ceil(centerY + limitY * squash) + 2);
    const dz = height - R,
      hasWheel = Math.abs(dz) < R + 0.04;
    const brightness =
      1 - 0.27 * (1 - phase) + pose.lit * 0.043 * (0.55 + phase * 0.45);
    const boxZ = hasWheel ? box : planes[z];
    if (boxZ.left >= boxZ.right) continue;
    const slope = t * phase;
    const inv = 1 / (1 + slope * sin);
    const du = (cos * inv) / 14,
      dv = ((sin + slope) * inv) / 14;
    const ru = Math.abs(du) > 1e-7 ? 1 / du : 1e8,
      rv = Math.abs(dv) > 1e-7 ? 1 / dv : 1e8;
    const startU = (ru > 0 ? boxZ.back : boxZ.front) * ru,
      endU = (ru > 0 ? boxZ.front : boxZ.back) * ru;
    const startV = (rv > 0 ? boxZ.left : boxZ.right) * rv,
      endV = (rv > 0 ? boxZ.right : boxZ.left) * rv;
    for (let y = start; y < stop; y++) {
      const row = (y + 0.5 - centerY) / (14 * squash);
      // Intersect the scanline with the rotated footprint, keeping a
      // guard pixel on either side for ties at the 90 degree orientations.
      const u = row * sin * inv,
        v = -row * cos * inv;
      const ux = centerX - 0.5 - u * ru,
        vx = centerX - 0.5 - v * rv;
      const left = Math.max(1, Math.floor(Math.max(ux + startU, vx + startV)));
      const right = Math.min(
        115,
        Math.ceil(Math.min(ux + endU, vx + endV)) + 1,
      );
      let along = u + (left + 0.5 - centerX) * du,
        across = v + (left + 0.5 - centerX) * dv;
      for (let x = left; x < right; x++, along += du, across += dv) {
        if (
          out[y * 116 + x] ||
          Math.abs(along) >= long ||
          Math.abs(across) >= half + 0.16
        )
          continue;
        const i = Math.floor(across / cross + w / 2),
          j = Math.floor(along / scale + h / 2);
        if (j < 0 || j >= h) continue;
        let color = i >= 0 && i < w ? base[j * w + planeOffset + i] : 0;
        if (hasWheel && Math.abs(across) > half - 0.43) {
          const ahead = along > 0,
            local = along - ((ahead ? front : rear) - 0.5) * h * scale;
          const side = across > 0 ? 1 : -1,
            lat = across - side * (half - 0.163);
          const u = ahead ? local * tx - lat * ty : local,
            ax = ahead ? lat * tx + local * ty : lat;
          const r2 = (u * u + dz * dz) / (R * R);
          if (r2 < 1.12 && Math.abs(ax) < 0.153) {
            color = tone(17, 20, 35);
            if (ax * side > 0.062 && r2 < 0.54) {
              const spoke = Math.cos(Math.atan2(dz, u) * spokes + rimAngle);
              let value =
                r2 > 0.39
                  ? 0.87
                  : r2 < 0.06
                    ? 1.04
                    : spoke > -0.18
                      ? 0.76
                      : 0.25;
              if (r2 > 0.44 && dz > 0) value = 1.11;
              color = tone(rim[0] * value, rim[1] * value, rim[2] * value);
            }
          } else if (r2 < 1.11 && side * ax >= 0.153) color = 0;
        }
        if (!color) continue;
        const edge = Math.abs(across) / half;
        const shoulder = phase > 0.42 && edge > 0.61 && edge < 0.92;
        const br =
          brightness + (shoulder ? 0.078 * Math.sin(angle + across * 1.8) : 0);
        let red = color & 255,
          green = (color >> 8) & 255,
          blue = (color >> 16) & 255;
        const glass = phase > 0.47 && blue > red * 1.4 && blue > green * 1.1;
        const gloss =
          glass &&
          Math.abs(
            Math.sin(
              across * 4 + along * 1.7 + angle * 2 + height + pose.lit * 0.13,
            ),
          ) > 0.947
            ? 29
            : 0;
        const ridge =
          phase > 0.38 && edge > 0.71 && edge < 0.79 && red > 120 ? 9 : 0;
        out[y * 116 + x] = tone(
          red * br + ridge + gloss * 0.46,
          green * br + ridge + gloss,
          blue * (br + 0.025) + ridge + gloss * 1.35,
        );
      }
    }
  }
  // Trace the external silhouette once, never the seams between layers.
  const boundary = 0xff291b14;
  // A separate coverage sample prevents the far edge propagating down the row.
  const source = coverage;
  source.set(out);
  const bx =
    Math.ceil((Math.abs(cos) * long + Math.abs(sin) * (half + 0.16)) * 14) + 4;
  for (let y = Math.max(2, 42 - limitY); y < Math.min(114, 68 + limitY); y++)
    for (let i = y * 116 + 58 - bx; i < y * 116 + 58 + bx; i++) {
      if (!source[i]) continue;
      if (!out[i + 1]) out[i + 1] = boundary;
      if (!out[i + 116]) out[i + 116] = boundary;
      if (!out[i - 1]) out[i - 1] = boundary;
      if (!out[i - 116]) out[i - 116] = boundary;
    }
  g.putImageData(img, 0, 0);
  return g.canvas;
}
