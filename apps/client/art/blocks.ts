import { sign, printSigns, registerSigns } from "./lettering";
import type { Sky } from "./lighting";
import { canvas, ink, bounded, type Pen } from "./base";
import { type Obj, rng } from "../../../packages/map-data";
const tiles = new Map<string, HTMLCanvasElement>();
import { frontageDetails } from "./landmarks";
import type { Bounce } from "./occlusion";
import { frontage, address } from "./elevations";
import { roofDetails, roofSurface, tiled } from "./roof";
const navy = "#121932",
  rim = "#76839a",
  teal = "#18dfc1",
  cream = "#fff2c9";
const stores = ["星港 MART 24H", "星港车行  AUTO", "东岸  GARAGE"],
  shortNames = ["星港 MART", "星港车行", "东岸改装"];
registerSigns([...stores, ...shortNames], cream);
export function texture(o: Obj, face: number, lit = false) {
  const { type, n } = o,
    roof = face === 0,
    side = face > 1;
  let w = Math.round((side ? o.d : o.w) * 12),
    h = Math.round((roof ? o.d : o.h) * 12),
    key = [type, n, face, w, h, address(o), lit && !roof].join();
  if (tiles.has(key)) return tiles.get(key)!;
  const c = canvas(w, h),
    { box: b, line: l, label: t } = ink(c),
    rand = rng(n * 365 + 27);
  const shop = ["mart", "dealer", "tune"].includes(type),
    cargo = type === "cargo";
  const ac = [teal, "#7cf1fa", "#ff9550"][n],
    paint = ["#b5444b", "#435778", "#25606a", "#c98343"][n % 4];
  if (roof && roofSurface(c, o)) return bounded(tiles, key, c.canvas, 420);
  if (!roof && !shop) {
    frontage(c, o, face, lit);
    return bounded(tiles, key, c.canvas, 420);
  }
  b(0, 0, w, h, navy);
  if (cargo) {
    b(1, 1, w - 2, h - 2, paint);
    for (let x = 4; x < w; x += 6) {
      b(x, 2, 2, h - 4, "#111d393d");
      b(x + 2, 2, 1, h - 4, "#ffdca330");
    }
    b(0, 0, w, 2, "#fff7bb63");
  } else if (roof) {
    b(1, 1, w - 2, h - 2, "#748199");
    b(3, 3, w - 6, h - 6, "#2e3855");
    b(6, 7, w - 12, h - 13, "#48536e");
    for (let i = 9; i < w - 8; i += 14) b(i, 7, 1, h - 13, "#212c503b");
    for (let i = 10; i < h - 6; i += 14) b(6, i, w - 12, 1, "#20294240");
    for (let i = 0; i < 100; i++)
      b(
        6 + rand() * (w - 19),
        7 + rand() * (h - 15),
        1 + rand() * 6,
        1,
        "#b9cbed20",
      );
    for (let i = 0; i < 3; i++) {
      b(23 + i * 3, 5, 2, h * 0.45, "#253352");
      b(23 + i * 3, 4, 1, h * 0.45, "#abb3bd");
    }
    for (let i = 0; i < 3; i++) {
      let x = 15 + i * 26,
        y = i === 2 ? 14 : h * 0.36;
      b(x + 3, y + 5, 24, 22, "#212a46");
      b(x, y, 23, 22, "#8c97a8");
      b(x, y, 23, 2, "#d8d6c6");
      b(x + 2, y + 2, 19, 17, "#58647c");
      for (let a = 0; a < 360; a += 5) {
        let dx = Math.cos(a * 0.01745),
          dy = Math.sin(a * 0.01745);
        b(x + 11 + 8 * dx, y + 10 + 8 * dy, 1, 1, navy);
        if (a % 45 === 0)
          l(x + 11, y + 10, x + 11 + 6 * dx, y + 10 + 6 * dy, "#9fa6b7", 2);
      }
      b(x + 10, y + 9, 3, 3, navy);
    }
    b(w - 40, 11, 30, 22, "#25314c");
    b(w - 42, 9, 30, 20, "#626d87");
    for (let y = 12; y < 27; y += 3) b(w - 39, y, 23, 1, "#293651");
    b(0, h - 6, w, 4, "#9ca5b5");
    b(1, h - 2, w - 2, 2, "#414e68");
    if (shop) {
      b(2, h - 5, w - 4, 2, ac);
      b(w * 0.53, h - 13, w * 0.27, 6, navy);
    }
  } else if (side) {
    b(1, 1, w - 2, h - 2, "#404663");
    for (let y = 8; y < h - 10; y += 24)
      for (let x = 6; x < w - 18; x += 23) {
        b(x, y, 17, 14, navy);
        b(x + 2, y + 1, 13, 10, rand() > 0.64 ? "#ffbc78" : "#283354");
        b(x + 7, y + 1, 2, 11, "#394059");
        b(x - 1, y + 14, 19, 2, rim);
      }
    b(w - 9, 1, 3, h - 1, "#242d47");
    b(w - 7, 1, 1, h - 1, rim);
  } else {
    const top = h - 68;
    b(0, top, w, h - top, navy);
    // Shopfront, banded awning and shelf stock
    for (let x = 6; x < w - 15; x += 23) {
      b(x, top + 23, 21, h - top - 27, "#ffe298");
      b(x, top + 24, 21, 7, "#fff6ca");
      b(x + 2, top + 24, 17, 2, "#fff");
      for (let j = h - 9; j > top + 32; j -= 8) {
        b(x, j, 21, 3, "#97586a");
        for (let i = 0; i < 5; i++)
          b(
            x + 4 * i,
            j - 5 + rand() * 2,
            3,
            5,
            ["#ef735a", "#37a298", "#ffe9a1", "#feaa4b", "#63547e"][
              Math.floor(rand() * 5)
            ],
          );
      }
      b(x + 1, top + 23, 3, h - top - 27, "#ffffff52");
      b(x + 16, top + 23, 1, h - top - 27, "#fff5cb88");
      b(x, h - 8, 21, 4, ac);
    }
    if (type === "tune" || type === "dealer") {
      for (let x of [8, w - 84]) {
        b(x, top + 24, 75, 41, "#23304b");
        if (type === "tune") {
          for (let y = 0; y < 7; y++) {
            b(x + 2, top + 25 + y * 5, 71, 4, "#687388");
            b(x + 2, top + 25 + y * 5, 71, 1, "#a4aabb");
          }
          b(x + 2, h - 12, 71, 5, "#db803d");
          b(x + 14, h - 9, 46, 5, navy);
          t("P I T   0" + (x === 8 ? 1 : 2), x + 38, h - 27, navy);
        } else {
          b(x + 1, top + 24, 73, 29, "#689eaf");
          b(x + 1, top + 25, 73, 3, "#dfefed");
          b(x + 3, h - 19, 69, 12, "#b2c6bc");
          b(x + 9, h - 21, 57, 10, navy);
          b(x + 22, h - 27, 24, 12, navy);
          b(x + 20, h - 26, 27, 8, "#f4ce90");
          b(x + 25, h - 25, 18, 7, "#283250");
          b(x + 10, h - 20, 56, 7, x === 8 ? "#ff5a4d" : "#ffe6ae");
          for (let j of [16, 51]) b(x + j, h - 16, 9, 8, navy);
          for (let j of [1, 35, 72]) b(x + j, top + 24, 2, 42, navy);
        }
      }
    }
    const door = Math.floor(w / 2) - 16;
    b(door - 2, top + 22, 36, h - top - 22, navy);
    for (let i of [door, door + 16]) {
      b(i, top + 25, 14, h - top - 27, "#538799");
      b(i, top + 25, 14, 9, "#9ce3db");
      b(i, h - 21, 14, 4, ac);
      b(i + 3, h - 23, 7, 8, cream);
      b(i + 4, h - 22, 5, 3, "#ea5761");
      b(i + 11, h - 17, 1, 8, "#fff");
    }
    b(0, top + 1, w, 20, "#fff4d4");
    if (shop) {
      b(0, top + 1, w, 4, ac);
      b(0, top + 6, w, 2, "#fa624c");
      b(0, top + 16, w, 4, ac);
      b(w / 2 - 57, top - 1, 114, 23, "#162342");
      sign(c, stores[n], w / 2 + 6, top + 10, 98, 21, cream, shortNames[n]);
      for (let j = 0; j < 3; j++)
        b(w / 2 - 54 + 4 * j, top + 6, 3, 10, [ac, "#fc5955", cream][j]);
    }
    for (let x of [1, w - 5]) b(x, top + 22, 4, h - top - 23, "#b0a6a0");
  }
  return bounded(tiles, key, c.canvas, 450);
}
function wallSpot(c: Pen, u: number, v: number, hit: Bounce) {
  const spot = c.createRadialGradient(u, v, 1, u, v, 25);
  spot.addColorStop(0, hit.color + "ad");
  spot.addColorStop(0.45, hit.color + "68");
  spot.addColorStop(1, hit.color + "00");
  c.save();
  c.globalAlpha *= hit.power;
  c.fillStyle = spot;
  c.fillRect(u - 25, v - 25, 50, 50);
  c.restore();
}
// Submit the same clipped additive gradient once during scene setup so the
// first headlight touching a wall need not initialize it during a race.
let warmed = false;
export function prepareWallLight() {
  if (warmed) return;
  warmed = true;
  const c = canvas(64, 64, { alpha: false });
  c.transform(1, -0.12, 0, 1, 0, 6);
  c.beginPath();
  c.rect(0, 0, 60, 54);
  c.clip();
  c.globalCompositeOperation = "lighter";
  wallSpot(c, 30, 45, { x: 0, y: 0, color: "#fff2c8", power: 0.5 });
  canvas(64, 64).drawImage(c.canvas, 0, 0);
}
export function building(
  c: Pen,
  o: Obj,
  angle: number,
  sq: number,
  z: number,
  sky: Sky,
  hits?: Bounce[],
) {
  let a = Math.cos(angle),
    s = Math.sin(angle),
    W = o.w / 2,
    D = o.d / 2,
    H = o.h * z;
  function plane(
    face: number,
    x: number,
    y: number,
    w: number,
    d: number,
    shade: number,
  ) {
    const lamp = sky.night > 0.18 + (address(o) % 50) * 0.008;
    let img = texture(o, face, lamp);
    c.save();
    c.transform(
      (w * a - d * s) / img.width,
      ((w * s + d * a) * sq) / img.width,
      0,
      H / img.height,
      x * a - y * s,
      (x * s + y * a) * sq - H,
    );
    c.drawImage(img, 0, 0);
    if (sky.night > 0.02) {
      c.fillStyle = "rgba(9,14,51," + 0.3 * sky.night + ")";
      c.fillRect(
        0,
        0,
        img.width,
        face === 1 ? Math.max(0, img.height - 62) : img.height,
      );
    }
    const incidence =
      face === 1 ? -sky.dy * Math.sign(y) : -sky.dx * Math.sign(x);
    const sun = Math.max(0, incidence) * (1 - sky.night);
    if (sun > 0.01) {
      c.fillStyle = "rgba(255,183,100," + sun * (0.08 + 0.14 * sky.amber) + ")";
      c.fillRect(0, 0, img.width, img.height);
    }
    if (shade) {
      c.fillStyle = "rgba(12,20,52," + shade + ")";
      c.fillRect(0, 0, img.width, img.height);
    }
    if (hits) {
      c.beginPath();
      c.rect(0, 0, img.width, img.height);
      c.clip();
      c.globalCompositeOperation = "lighter";
      for (const hit of hits) {
        if (Math.abs(face === 1 ? hit.y - y : hit.x - x) > 0.01) continue;
        const u = (face === 1 ? (hit.x - x) / w : (hit.y - y) / d) * img.width;
        const v = img.height - 9;
        wallSpot(c, u, v, hit);
      }
    }
    printSigns(c, img);
    c.restore();
  }
  if (a > 0) plane(1, -W, D, 2 * W, 0, 0);
  else plane(1, W, -D, -2 * W, 0, 0.2);
  if (s > 0) plane(2, W, D, 0, -2 * D, 0.1);
  else plane(2, -W, -D, 0, 2 * D, 0.1);
  const roof = texture(o, 0);
  const pitched = tiled(o);
  if (pitched && Math.abs(s) > 0.01) {
    c.save();
    c.translate(Math.sign(s) * a * W, Math.abs(s) * W * sq - H);
    c.transform(-s, a * sq, 0, 1, 0, 0);
    c.fillStyle = "#39405a";
    c.beginPath();
    c.moveTo(-D, 0);
    c.lineTo(0, -1.22);
    c.lineTo(D, 0);
    c.fill();
    c.fillStyle = "#968683";
    for (let i = -3; i <= 3; i++)
      c.fillRect(
        i * 0.32,
        -0.9 + Math.abs(i) * 0.1,
        0.12,
        0.88 - Math.abs(i) * 0.1,
      );
    c.restore();
  }
  c.save();
  c.translate(0, -H);
  if (pitched) {
    const crest = 1.2;
    for (const k of a > 0 ? [-1, 1] : [1, -1]) {
      c.save();
      c.translate(0, -crest);
      c.transform(a, s * sq, -s, a * sq + (k * crest) / D, 0, 0);
      c.drawImage(
        roof,
        0,
        k < 0 ? 0 : roof.height / 2,
        roof.width,
        roof.height / 2,
        -W - 0.18,
        k < 0 ? -D - 0.2 : 0,
        2 * W + 0.36,
        D + 0.2,
      );
      c.fillStyle =
        "rgba(5,13,42," + (0.29 * sky.night + (k < 0 ? 0.14 : 0)) + ")";
      c.fillRect(-W - 0.18, k < 0 ? -D - 0.2 : 0, 2 * W + 0.36, D + 0.2);
      c.restore();
    }
    c.restore();
    frontageDetails(c, o, a, s, sq, H, sky);
    return;
  }
  c.transform(a, s * sq, -s, a * sq, 0, 0);
  c.drawImage(roof, -W, -D, 2 * W, 2 * D);
  c.fillStyle = "rgba(8,15,52," + 0.39 * sky.night + ")";
  c.fillRect(-W, -D, 2 * W, 2 * D);
  c.fillStyle = "rgba(255,168,94," + 0.28 * sky.amber + ")";
  c.fillRect(-W, -D, 2 * W, 2 * D);
  c.restore();
  roofDetails(c, o, a, s, sq, H, sky);
  frontageDetails(c, o, a, s, sq, H, sky);
}
