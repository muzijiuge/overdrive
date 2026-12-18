import { project, neutral, type Pose } from "./volume";
import { paints, cars, setup } from "../../../packages/game-data";
import { canvas, tint, ink, squash, lift, bounded } from "./base";
import { geometry, layers } from "./geometry";
const fleet = geometry.map(({ model }) => {
  const img = new Image();
  img.src = "/" + model + ".png";
  return img;
});
export const preload = () => Promise.all(fleet.map((img) => img.decode()));
export type Stack = {
  sheet: HTMLCanvasElement;
  count: number;
  scale: number;
  cross?: number;
  rise?: number;
};
const library = new Map<string, Stack>(),
  angles = new Map<string, HTMLCanvasElement>();
export function vehicle(id: number, m = setup()) {
  const key = id + "-" + m.slice(0, 5).join();
  if (library.has(key)) return library.get(key)!;
  const paint = paints[m[0]],
    dark = "#0a1023",
    silver = ["#dce3ed", "#ffc257", "#6accca"][m[1]],
    lamp = ["#fffbc6", "#86edff", "#ffbb77"][m[4]];
  if (id < 6) {
    const source = fleet[id],
      stride = source.width,
      spec = geometry[id],
      W = stride / layers,
      H = source.height;
    if (W !== spec.columns || H !== spec.rows)
      throw Error("Invalid slice strip " + id);
    const c = canvas(stride, H, { willReadFrequently: true });
    c.drawImage(source, 0, 0);
    let frame = c.getImageData(0, 0, stride, H),
      d = frame.data,
      n = parseInt(paint.slice(1), 16);
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      let p = i >> 2,
        x = ((p % W) * 36) / W,
        y = (Math.floor(p / stride) * 79) / H,
        z = Math.floor((p % stride) / W);
      const glass = z > 12 && d[i + 2] > d[i] * 1.2;
      const trim = z < 7 || (y > 75 && z < 16) || (y < 4 && z < 15);
      const material =
        !glass &&
        !trim &&
        d[i] > 112 &&
        d[i + 1] > 96 &&
        d[i + 2] <= d[i] + 42 &&
        Math.abs(d[i] - d[i + 1]) < 65;
      if (m[0] && material) {
        const value = (d[i] * 0.53 + d[i + 1] * 0.37 + d[i + 2] * 0.1) / 244;
        const highlight = Math.max(0, value - 0.91) * 410;
        d[i] = (n >> 16) * value + highlight;
        d[i + 1] = ((n >> 8) & 255) * value + highlight;
        d[i + 2] = (n & 255) * value + highlight + Math.max(0, 1 - value) * 24;
      }
      if (
        m[3] &&
        material &&
        z > 12 &&
        Math.abs(x - 18) < 3 &&
        Math.abs(x - 18) > 0.42
      ) {
        const darkStripe = m[3] === 2;
        d[i] = darkStripe ? 28 : 240;
        d[i + 1] = darkStripe ? 35 : 65;
        d[i + 2] = darkStripe ? 56 : 49;
      }
      if (id === 2 && m[2] && y < 7 && z >= 19) d[i + 3] = 0;
      if (
        m[4] &&
        y > 75 &&
        z >= 7 &&
        z < 15 &&
        Math.abs(x - 18) > 7 &&
        d[i + 2] > 140
      ) {
        let v = parseInt(lamp.slice(1), 16);
        d[i] = v >> 16;
        d[i + 1] = (v >> 8) & 255;
        d[i + 2] = v & 255;
      }
    }
    c.putImageData(frame, 0, 0);
    if (m[2]) {
      const { box } = ink(c),
        high = m[2] === 2,
        step = spec.len / H,
        mount = Math.round(0.18 / step),
        depth = Math.round((high ? 0.29 : 0.2) / step),
        left = Math.round(W / 4),
        posts = [left, W - left - 2];
      // Find the deck after removing Tide's factory wing. Keep the end
      // plates inside the strip and the same origin as the body.
      const decks = posts.map((x) => {
        let z = layers - 1;
        while (z > 0 && !d[4 * (mount * stride + z * W + x) + 3]) z--;
        return z;
      });
      const top = Math.min(
        layers - 2,
        Math.max(...decks) +
          (high ? Math.round((0.3 * layers) / spec.height) : 2),
      );
      for (const [i, x] of posts.entries())
        for (let z = decks[i] + 1; z < top; z++)
          box(W * z + x, mount - 1, 2, 3, dark);
      box(
        W * (top - 1) + 2,
        1,
        W - 4,
        depth,
        high ? "#252c45" : tint(paint, -52),
      );
      box(W * top + 1, 1, W - 2, depth, high ? dark : paint);
      box(W * top + 1, 1, W - 2, 1, "#b3bbc4");
      if (high)
        for (const x of [1, W - 3]) {
          box(W * top + x, 0, 2, depth + 2, dark);
          box(W * (top + 1) + x, 0, 2, depth + 2, paint);
        }
    }
    return bounded(
      library,
      key,
      {
        sheet: c.canvas,
        count: layers,
        scale: spec.len / H,
        cross: spec.span / W,
        rise: spec.height / layers,
      },
      55,
    );
  }
  const w = id === 8 ? 30 : 26,
    h =
      id === 8
        ? 92
        : id === 7
          ? 61
          : Math.round((cars[id] || cars[1]).len * 13);
  const wagon = id === 5 || id === 0,
    van = id === 7 || id === 8,
    bus = id === 8,
    police = id === 9,
    interceptor = police && m[0] === 6,
    taxi = id === 6,
    truck = id === 10;
  const count = van ? 34 : truck ? 28 : wagon ? 22 : 20,
    body = taxi
      ? "#ffb030"
      : interceptor
        ? "#23375c"
        : police
          ? "#e8eeff"
          : bus
            ? "#79ecdc"
            : paint;
  const c = canvas(w * count, h),
    { box } = ink(c);
  for (let z = 0; z < count; z++) {
    c.save();
    c.translate(z * w, 0);
    const axle = [Math.round(h * 0.19), Math.round(h * 0.81)];
    if (z >= 3 && z <= 12) {
      const trim = z === 3 || z === 8,
        dz = z < 6 ? 2 : z === 12 ? 3 : 1;
      box(
        2,
        dz,
        w - 4,
        h - dz * 2,
        trim ? dark : tint(body, z < 8 ? -78 : -23),
      );
      box(4, dz - 1, w - 8, h - dz * 2 + 2, trim ? dark : body);
      box(1, 5, w - 2, h - 10, trim ? dark : tint(body, z === 11 ? 23 : -48));
      if (police || m[3])
        box(
          1,
          h * 0.37,
          w - 2,
          h * 0.28,
          interceptor
            ? "#d0e5ef"
            : police
              ? "#226dcc"
              : m[3] === 1
                ? "#ee5348"
                : dark,
        );
      if (interceptor && z === 12) {
        for (const edge of [3, w - 6])
          box(edge, h * 0.68, 3, h * 0.24, "#5d8eb6");
        for (let j = 0; j < 3; j++) box(8, h - 13 + j * 3, 10, 1, "#08112b");
        box(4, 2, w - 8, 4, "#101630");
      }
      if (z > 6 && z < 11) {
        for (let i of [3, w - 9]) {
          box(i, 0, 6, 3, "#ff2342");
          box(i, h - 3, 6, 3, lamp);
          box(i, 0, 2, 2, "#ffb243");
        }
        box(w / 2 - 3, 0, 6, 2, "#ffffdb");
        box(w / 2 - 3, h - 2, 6, 2, dark);
      }
      if (z === 4) box(5, 0, 3, 2, "#98a1ad");
      if (z === 12) {
        for (let x of [5, w - 7]) box(x, h * 0.65, 2, h * 0.26, tint(body, 34));
        if (id === 3 || m[3])
          for (let i of [-4, 1]) box(w / 2 + i, 3, 3, h - 6, dark);
        if (id === 4 || id === 3)
          for (let y = 0; y < 3; y++) box(8, h - 13 + y * 3, 10, 1, dark);
      }
    }
    if (z < 10)
      for (let cy of axle)
        for (let x of [0, w - 4]) {
          let r = Math.round(Math.sqrt(25 - (z - 4.5) ** 2));
          box(x, cy - r, 4, r * 2, dark);
          if (z >= 2 && z <= 7) {
            let l = z === 2 || z === 7 ? 2 : 3;
            box(x, cy - l, 4, 2 * l, silver);
            if (z === 4 || z === 5) box(x, cy - 1, 4, 2, dark);
          }
        }
    if (
      z > 12 &&
      z <= (van ? 31 : truck ? 25 : wagon ? 20 : id === 4 ? 16 : 18)
    ) {
      let k = z - 13,
        a =
          (wagon || van ? 2 : truck ? h * 0.47 : id === 3 ? 14 : 9) +
          (wagon || van || truck ? 0 : 1.3) * k,
        b =
          h *
            (van
              ? 0.94
              : truck
                ? 0.87
                : id === 3
                  ? 0.57
                  : id === 4
                    ? 0.76
                    : 0.69) -
          k * (van || truck ? 0.23 : 1.52),
        edge = van ? 2 : 3 + Math.floor(k / 4);
      const roof =
        z === (van ? 31 : truck ? 25 : wagon ? 20 : id === 4 ? 16 : 18);
      box(edge - 1, a, w - edge * 2 + 2, b - a, dark);
      box(edge, a + 1, w - edge * 2, b - a - 2, roof ? body : "#1b3458");
      if (!roof) {
        box(edge + 1, b - 3, w - edge * 2 - 2, 2, "#43698c");
        box(edge + 3 + (k % 5), b - 3, 3, 2, "#80c3cd");
        for (let i of [edge - 1, w - edge - 1]) {
          for (let y = a + 3; y < b - 2; y += van ? 11 : 16)
            box(i, y, 2, 2, dark);
          box(i, b - 7, 2, 4, "#49799c");
        }
        if (z === 13) box(0, b - 4, w, 3, body);
      } else {
        box(edge + 1, a + 1, w - edge * 2 - 2, 2, tint(body, 36));
        if (id === 3 || m[3])
          for (let x of [-4, 1]) box(w / 2 + x, a + 1, 3, b - a - 2, dark);
        if (wagon || bus)
          for (let x of [edge, w - edge - 2])
            box(x, a + 2, 2, b - a - 5, "#405163");
      }
    }
    if (truck && z > 12) {
      box(1, 1, w - 2, h * 0.45, "#949da8");
      if (z === 27)
        for (let i = 3; i < w - 1; i += 4) box(i, 2, 2, h * 0.44, "#cccdbc");
    }
    if (z === 19 && (police || taxi)) {
      box(5, h / 2 - 3, 16, 5, dark);
      box(6, h / 2 - 2, 14, 3, taxi ? "#ffdf99" : "#f35");
      if (police) box(13, h / 2 - 2, 7, 3, "#52beff");
    }
    if ((m[2] || id === 4) && z === 15)
      box(1, 2, w - 2, m[2] === 2 ? 5 : 3, dark);
    c.restore();
  }
  return bounded(library, key, { sheet: c.canvas, count, scale: 1 / 13 }, 55);
}
export function sprite(
  id: number,
  m: number[],
  a: number,
  pose: Pose = neutral,
) {
  const idx = ((Math.round((a * 128) / Math.PI) % 256) + 256) % 256;
  const key =
    id +
    "-" +
    m.slice(0, 5).join() +
    "@" +
    idx +
    (id < 6
      ? "/" +
        [pose.wheel, pose.steer, pose.roll, pose.pitch ?? 0, pose.lit].join(",")
      : "");
  if (angles.has(key)) return angles.get(key)!;
  if (id < 6)
    return bounded(
      angles,
      key,
      project(vehicle(id, m), id, m, (idx * Math.PI) / 128, pose),
      352,
    );
  const { sheet, count, scale, cross = scale, rise = scale } = vehicle(id, m),
    w = sheet.width / count,
    h = sheet.height;
  const g = canvas(116, 116),
    theta = (idx * Math.PI) / 128 - Math.PI / 2,
    s = scale * 14;
  for (let z = 0; z < count; z++) {
    g.setTransform(
      s,
      0,
      0,
      s * squash,
      58,
      65 - Math.round(z * rise * 14 * lift),
    );
    g.rotate(theta);
    g.scale(cross / scale, 1);
    g.drawImage(sheet, z * w, 0, w, h, -w / 2, -h / 2, w, h);
  }
  return bounded(angles, key, g.canvas, 352);
}
