import { type Actor, type State } from "../../packages/protocol";
import {
  details,
  green,
  terrain,
  dist,
  clamp,
  places,
  type XY,
  type Obj,
} from "../../packages/map-data";
import { type Settings, setup } from "../../packages/game-data";
import { speed, wrap } from "../../packages/physics";
import { squash as Q, lift as Z, canvas, ink, type Pen } from "./art/base";
import { building, prepareWallLight } from "./art/blocks";
import { prepareRoad, ground } from "./art/ground";
import { intersection, type Bounce } from "./art/occlusion";
import { Fleet } from "./art/fleet";
const structures = [
  "shop",
  "mart",
  "tune",
  "dealer",
  "office",
  "shed",
  "cargo",
];
import { Trails } from "./art/trails";
import {
  daylight,
  shadow,
  carShadow,
  gradeGround,
  pool as glow,
  reflection,
  glitter,
  beams,
  vehicleLights,
} from "./art/lighting";
import { streetModel, lampHead, bulbHeight } from "./art/street-models";
import { monument } from "./art/monuments";
export class Scene {
  c: Pen;
  x = 0;
  y = 0;
  a = -0.17;
  scale = 1;
  labels = new Map<string, HTMLCanvasElement>();
  trails = new Trails();
  fleet = new Fleet();
  visiblePlayers = 0;
  last = 0;
  mileage = new Map<string, number>();
  constructor(el: HTMLCanvasElement) {
    this.c = el.getContext("2d", { alpha: false })!;
    prepareWallLight();
  }
  draw(s: State, p: Actor, opts: Settings, intro = false) {
    const c = this.c,
      e = c.canvas,
      now = performance.now() / 1000,
      dt = clamp(now - this.last, 0, 0.08),
      v = speed(p);
    this.last = now;
    const w = Math.round(innerWidth / Math.max(1, innerHeight / 466)),
      h = 466;
    if (e.width !== w || e.height !== h) {
      e.width = w;
      e.height = h;
      c.imageSmoothingEnabled = false;
    }
    let yaw = opts.follow ? -p.a - Math.PI / 2 : -0.17;
    this.a += wrap(yaw - this.a) * Math.min(dt * 5, 1);
    const a = this.a,
      C = Math.cos(a),
      S = Math.sin(a);
    const mix = 1 - Math.exp(-dt * 8),
      lead = 0.22 + 0.003 * v;
    const bias =
      clamp(v / 20) *
      (p.steer * 0.12 +
        clamp((p.vx * Math.sin(p.a) - p.vy * Math.cos(p.a)) / 12, -1, 1) *
          0.07);
    const tx = p.x + p.vx * lead - Math.sin(p.a) * bias * 8,
      ty = p.y + p.vy * lead + Math.cos(p.a) * bias * 8;
    if (Math.hypot(this.x - p.x, this.y - p.y) > 15) {
      this.x = tx;
      this.y = ty;
    }
    this.x += (tx - this.x) * mix;
    this.y += (ty - this.y) * mix;
    this.scale += (opts.zoom / (1 + v * 0.012) - this.scale) * mix;
    const z = 13 * this.scale,
      midX = w * (intro ? 0.678 : 0.5),
      midY = h * (intro ? 0.61 : 0.534);
    const r = Math.hypot(w * (intro ? 0.69 : 0.51), h * 0.8) / z + 6;
    const pos = (o: XY) => ({
      x: (o.x - this.x) * C - (o.y - this.y) * S,
      y: ((o.y - this.y) * C + (o.x - this.x) * S) * Q,
    });
    const at = (o: XY) => {
      let f = pos(o);
      c.setTransform(
        z,
        0,
        0,
        z,
        Math.round(midX + f.x * z),
        Math.round(midY + f.y * z),
      );
      return f;
    };
    const flat = () => c.transform(C, S * Q, -S, C * Q, 0, 0);
    const sky = daylight(s.hour, s.rain),
      night = sky.night;
    const objects = terrain
      .near(this, r + 16)
      .concat(details.near(this, r + 6))
      .filter((o) => {
        let q = pos(o);
        return (
          Math.abs(q.x * z + midX - w / 2) < w / 2 + z * 13 &&
          q.y * z + midY > -z * 15 &&
          (q.y - o.h * Z) * z + midY < h + z * 13
        );
      });
    const cars = s.others.filter((o) => {
      const q = pos(o);
      return (
        Math.abs(midX + q.x * z - w / 2) < w * 0.5 + z * 16 &&
        Math.abs(midY + q.y * z - h / 2) < h * 0.5 + z * 16
      );
    });
    cars.push(p);
    if (this.mileage.size > 48)
      for (const id of this.mileage.keys())
        if (!cars.some((o) => o.id === id)) this.mileage.delete(id);
    for (let o of objects)
      if (o.type === "parked")
        cars.push({
          ...p,
          x: o.x,
          y: o.y,
          a: Math.PI / 2,
          car: o.n,
          m: setup(o.n === 2 ? 1 : 3),
          keys: 0,
          id: "park",
          steer: 0,
          hazard: false,
          name: "",
          hit: 0,
          slip: 0,
          vx: 0,
          vy: 0,
        });
    at(this);
    flat();
    c.translate(-this.x, -this.y);
    ground(c, this, r, now);
    prepareRoad(this, p.vx, p.vy, r);
    const lamps = objects.filter((o) => o.type === "lamp").map(lampHead);
    for (const o of objects)
      if (!["gate", "boat", "buoy", "lanterns", "parked"].includes(o.type))
        shadow(c, o, sky, structures.includes(o.type), opts.low);
    for (const o of cars) if (o.id !== "ghost") carShadow(c, o, sky, lamps);
    this.trails.draw(c, p, cars, s.rain, now, opts.low);
    c.resetTransform();
    gradeGround(c, w, h, sky);
    for (let o of objects) {
      at(o);
      if (o.type === "lamp") {
        at(lampHead(o));
        glow(c, 0, 0, opts.low ? 4 : 8.4, "#ffb564", 0.51 * night);
        const span = o.x > 329 && o.x < 466;
        if (!opts.low && (s.rain || o.y > 19 || span))
          glitter(c, o, "#ffb667", night * 0.56, now, o.y > 19 || span);
      }
      if (o.type === "signal" && s.rain)
        glitter(
          c,
          o,
          green(s.tick, true) ? "#29e9b8" : "#ff4054",
          night * 0.26,
          now,
        );
      if (o.type === "gate" || o.type === "tower" || o.type === "orbit") {
        const color = o.type === "orbit" ? "#42f1e0" : "#ffab51";
        glow(c, 0, 0, 6.5, color, night * 0.29);
        if (!opts.low && s.rain) glitter(c, o, color, night * 0.55, now);
      }
      if (o.type === "lanterns")
        glow(c, 0, 0, 8, "#fe7432", night * 0.37, 0.43);
      if (
        ["mart", "dealer", "tune", "shop", "shed", "office"].includes(o.type)
      ) {
        c.save();
        flat();
        glow(
          c,
          0,
          o.d / 2,
          10,
          o.type === "shop"
            ? ["#fd7749", "#f08f55", "#85bbf7"][o.n % 3]
            : o.type === "shed"
              ? "#ffc173"
              : o.type === "office"
                ? "#70b9ff"
                : "#4af7e0",
          (o.type === "office" || o.type === "shed" ? 0.21 : 0.34) * night,
          0.62,
        );
        c.restore();
        if (!opts.low) reflection(c, o, a, sky, now);
      }
    }
    const bounce = new Map<Obj, Bounce[]>(),
      blocks = objects.filter((o) => structures.includes(o.type));
    for (let o of cars) {
      at(o);
      c.save();
      flat();
      c.rotate(o.a);
      if (o.id !== "park" && o.id !== "ghost")
        beams(c, o, sky, blocks, cars, bounce, opts.low);
      if (o.siren) {
        const red = (s.tick + Number(o.id.slice(1) || 0) * 5) % 22 > 10;
        for (const side of [-1, 1]) {
          const col = red === (side === 1) ? "#ff1545" : "#2370ff";
          glow(c, 0, 1.6 * side, 5.4, col, 0.46, 0.64);
          if (!opts.low && s.rain) {
            c.save();
            c.translate(0.3, 1.5 * side);
            glitter(
              c,
              { ...o, type: "light", w: 1, d: 1, h: 1, n: 1 },
              col,
              0.66,
              now,
            );
            c.restore();
          }
        }
      }
      c.restore();
    }
    this.fleet.begin(
      cars.filter((o) => {
        const q = pos(o);
        return (
          Math.abs(midX + q.x * z - w / 2) <= w / 2 + z * 4.5 &&
          Math.abs(midY + q.y * z - h / 2) <= h / 2 + z * 5
        );
      }),
      p,
      a,
      opts.low,
    );
    const list: (Obj | Actor)[] = [
      ...objects.filter((o) => o.type !== "parked"),
      ...cars,
    ];
    list.sort((u, v) => (u.y - v.y) * C + (u.x - v.x) * S);
    const player = pos(p);
    for (let o of list) {
      const f = at(o);
      if ("type" in o) {
        const block = structures.includes(o.type);
        // Shadows, wet reflections and light sources need the wider search
        // above. Avoid projecting small solids whose entire footprint, height
        // and glow fall outside the canvas, especially during camera turns.
        if (
          !block &&
          o.type !== "tower" &&
          o.type !== "gate" &&
          o.type !== "orbit" &&
          o.type !== "pylon" &&
          o.type !== "crane" &&
          o.type !== "pole"
        ) {
          const margin = Math.max(5, (o.w + o.d) * 0.5 + 2);
          if (
            Math.abs(midX + f.x * z - w * 0.5) > w * 0.5 + z * margin ||
            midY + f.y * z < -z * margin ||
            midY + f.y * z > h + z * (margin + o.h * Z)
          )
            continue;
        }
        const covers =
          block ||
          o.type === "board" ||
          o.type === "ramp" ||
          o.type === "gate" ||
          o.type === "crane" ||
          o.type === "orbit" ||
          o.type === "tower"
            ? intersection(
                o.x - p.x,
                o.y - p.y,
                S,
                C,
                o.w * 0.5 + 1.34,
                o.d * 0.5 + 1.34,
              ) <
              (o.h * Z + 1.4) / Q
            : Math.abs(f.x - player.x) <
                (o.type === "tree" || o.type === "palm" ? 4 : 2.7) &&
              f.y - player.y < o.h * Z + o.d * 0.5 + 2.2;
        if (f.y > player.y && covers) c.globalAlpha = 0.25;
        if (block) building(c, o, a, Q, Z, sky, bounce.get(o));
        else if (
          o.type !== "post" &&
          !streetModel(c, o, a, s.tick, night, now, s.feature)
        )
          monument(c, o.type, a);
        c.globalAlpha = 1;
        if (o.type === "lamp") {
          at(lampHead(o));
          glow(
            c,
            0,
            -bulbHeight,
            2.15,
            "#ffca83",
            night * (covers && f.y > player.y ? 0.08 : 0.31),
            1,
          );
        }
        if (o.type === "board")
          glow(c, 0, -5, 9, o.n ? "#39e4fa" : "#ff5c94", night * 0.33, 0.44);
        if (o.type === "market") glow(c, 0, -1.37, 6, "#ff903e", 0.26, 0.44);
        if (o.type === "signal")
          glow(
            c,
            (-5 * S * Math.sign(C)) / 13,
            (-(green(s.tick, true) ? 43 : 57) * Z) / 13 +
              (5 * Math.abs(C) * Q) / 13,
            1.1,
            green(s.tick, true) ? "#22dd9f" : "#ff4036",
            night * 0.4,
          );
        if (o.type === "sign")
          glow(c, 0, -5.4, 2.3, "#aaffda", night * 0.22, 1);
        if (o.type === "gate")
          for (const side of [-1, 1])
            glow(
              c,
              side * 4 * C,
              side * 4 * S * Q - 3.55,
              3.1,
              "#ff5426",
              night * 0.42,
              0.72,
            );
        if (o.type === "orbit") glow(c, 0, -4.55, 4.5, "#ffc053", night * 0.45);
        if (o.type === "crane")
          glow(c, -1.13, -5.1, 2.3, "#56e3ff", night * 0.32);
        if (o.type === "tower") {
          glow(c, 0, -6.94, 2.9, "#ffbb66", 0.16 + night * 0.6);
          if (night <= 0.01) continue;
          c.save();
          c.translate(0, -7.25);
          c.globalAlpha *= night;
          flat();
          c.rotate(s.tick * 0.004);
          c.globalCompositeOperation = "lighter";
          const ray = c.createLinearGradient(0, 0, 38, 0);
          ray.addColorStop(0, "#ffe09c29");
          ray.addColorStop(0.48, "#ffdd9612");
          ray.addColorStop(1, "#f9e29500");
          c.fillStyle = ray;
          for (let band = 1; band <= 5; band++) {
            const width = band * 1.03;
            c.beginPath();
            c.moveTo(0.8, -0.3);
            c.lineTo(38, -width);
            c.lineTo(38, width);
            c.lineTo(0.8, 0.3);
            c.fill();
          }
          c.restore();
        }
      } else {
        if (
          Math.abs(midX + f.x * z - w / 2) > w / 2 + z * 4.5 ||
          Math.abs(midY + f.y * z - h / 2) > h / 2 + z * 5
        )
          continue;
        const wheelKey = o.id,
          forward = o.vx * Math.cos(o.a) + o.vy * Math.sin(o.a);
        const travel = ((this.mileage.get(wheelKey) || 0) + forward * dt) % 128;
        if (!opts.low && o.id !== "park") this.mileage.set(wheelKey, travel);
        const receive = lamps.reduce(
          (v, l) => Math.max(v, 1 - dist(o, l) / 8),
          0,
        );
        const pose = {
          wheel:
            opts.low || (o !== p && dist(o, p) > 26) || Math.abs(forward) < 0.4
              ? 0
              : Math.round(travel * 33) & 15,
          steer: Math.round(o.steer * 2),
          roll: Math.round(-o.steer * clamp(Math.abs(forward) / 15) * 1.45),
          pitch:
            o.keys & 2 && forward > 5
              ? 1
              : (o.keys & 33) === 33 && forward > 3
                ? -1
                : 0,
          lit: Math.round(sky.night * (receive * 6 - 2) + sky.amber),
        };
        const img = this.fleet.draw(o, p, o.a + a, pose);
        if (o.id === "ghost") {
          c.globalAlpha = 0.34;
          c.drawImage(img, -58 / 14, -65 / 14, 116 / 14, 116 / 14);
          c.globalAlpha = 1;
          continue;
        }
        if (s.rain && !opts.low) {
          c.save();
          c.scale(1, -1);
          c.globalAlpha = 0.19;
          c.drawImage(img, -58 / 14, -65 / 14 - 0.72, 116 / 14, 116 / 14);
          c.restore();
        }
        c.drawImage(img, -58 / 14, -65 / 14, 116 / 14, 116 / 14);
        if (o.id !== "park") vehicleLights(c, o, o.a + a, night, s.tick);
      }
    }
    const poles = objects
      .filter((o) => o.type === "pole")
      .sort((u, v) => u.x - v.x);
    for (let i = 1; i < poles.length; i++) {
      const l = poles[i - 1],
        m = poles[i];
      if (m.x - l.x > 36) continue;
      const u = pos(l),
        v = pos(m);
      at(l);
      for (let j = 0; j < 3; j++) {
        const y = -8.48 + j * 0.31;
        c.beginPath();
        c.moveTo(0, y);
        c.quadraticCurveTo(
          (v.x - u.x) * 0.5,
          y + (v.y - u.y) * 0.5 + 2 + j * 0.2,
          v.x - u.x,
          y + v.y - u.y,
        );
        c.lineWidth = 0.069;
        c.strokeStyle = "#060e22ab";
        c.stroke();
      }
    }
    // Place nameplates in screen space, testing both sides of each car before
    // using a second row. Suppress distant labels if all positions are busy.
    c.resetTransform();
    const occupied: { x: number; y: number; w: number; h: number }[] = [];
    this.visiblePlayers = 0;
    const visibleCars = cars.map((o) => {
      const loc = pos(o);
      const x = Math.round(midX + loc.x * z),
        y = Math.round(midY + loc.y * z);
      if (o.name && o.id !== "ghost" && x >= 0 && x < w && y >= 0 && y < h)
        this.visiblePlayers++;
      const half = o.car === 8 ? 3.7 : 2.45;
      occupied.push({ x, y: y - 0.46 * z, w: half * z, h: 2.02 * z });
      return { x, y, o };
    });
    const pen = ink(c);
    for (const { x, y, o } of visibleCars
      .filter((v) => v.o !== p && v.o.name)
      .sort((u, v) => dist(p, u.o) - dist(p, v.o))) {
      const width = o.name.length * 12 + 10;
      if (x < width * 0.5 || x > w - width * 0.5 || y < 0 || y > h) continue;
      for (const y0 of [-3.56, 2.72, -5.32, 4.55]) {
        const py = Math.round(y + y0 * z);
        if (py < 14 || py > h - 10 || (py > h - 78 && (x < 160 || x > w - 175)))
          continue;
        if (
          occupied.some(
            (q) =>
              Math.abs(q.x - x) < q.w + width * 0.5 + 1 &&
              Math.abs(q.y - py) < q.h + 8,
          )
        )
          continue;
        occupied.push({ x, y: py, w: width * 0.5, h: 8 });
        pen.box(x - width * 0.5, py - 7, width, 15, "#101932ec");
        pen.box(x - width * 0.5, py - 7, 1, 15, "#62e3cb");
        let tag = this.labels.get(o.name);
        if (!tag) {
          const sprite = canvas(width, 16);
          ink(sprite).label(o.name, width / 2, 8, "#fff3cb");
          tag = sprite.canvas;
          if (this.labels.size >= 48) this.labels.clear();
          this.labels.set(o.name, tag);
        }
        c.drawImage(tag, x - width / 2, py - 8);
        break;
      }
    }
    c.resetTransform();
    if (s.rain && !opts.low) {
      c.fillStyle = "#bfebff66";
      for (let i = 0; i < 148; i++) {
        let x = (i * 1911 - now * 30 + w * 300) % w,
          y = (i * 359 + now * 233) % h;
        c.fillRect(x | 0, y | 0, 1, 4);
        c.fillRect((x - 1) | 0, (y + 4) | 0, 1, 3);
        if (i % 7 === 0) c.fillRect(x | 0, (y * 1.7) % h, 4, 1);
      }
    }
  }
}
