import {
  graph,
  key,
  green,
  dist,
  lights,
  stopLine,
  clamp,
  roads,
  type XY,
} from "../../packages/map-data";
import { wrap, speed } from "../../packages/physics";
import type { Actor } from "../../packages/protocol";

export type Bot = Actor & {
  a0: XY;
  b0: XY;
  u: number;
  cruise: number;
  wait: number;
  prev?: XY;
  next?: XY;
  target?: string;
  stuck: number;
  reverse?: number;
  unit?: number;
  shoulder?: number;
  bypass?: number;
};
const signals = new Set(lights.map(key));
const segment = (a: XY, b: XY) => key(a) + ">" + key(b);
const widths = new Map<string, number>();
const verge = new Map<string, number>();
for (const r of roads) {
  const offset = Math.min(1.94, r.w * 0.22);
  verge.set(segment(r.a, r.b), r.w * 0.5);
  verge.set(segment(r.b, r.a), r.w * 0.5);
  widths.set(segment(r.a, r.b), offset);
  widths.set(segment(r.b, r.a), offset);
}
const lane = (a: XY, b: XY) => widths.get(segment(a, b)) ?? 1.94;
const heading = (a: XY, b: XY) => Math.atan2(b.y - a.y, b.x - a.x);
const extent = (o: Bot) =>
  o.car === 8 ? 3.5 : o.car === 7 || o.car === 10 ? 2.7 : 2.25;
const radius = 6;
// Very acute merges overlap for longer. Reserve their approaches earlier.
const setback = new Map<string, number>();
for (const [id, nodes] of graph) {
  const [x, y] = id.split(",").map(Number);
  const dirs = nodes.map((p) => heading({ x, y }, p));
  const gap = Math.min(
    ...dirs.flatMap((a, i) =>
      dirs.slice(i + 1).map((b) => Math.abs(wrap(a - b))),
    ),
  );
  setback.set(id, gap < 0.4 ? 15 : gap < 0.67 ? 11.5 : gap < 0.91 ? 9 : 5.25);
}
// Continuous lane centre at both ends of the junction. Both segments
// evaluate the same curve across the handover at u == 0.
export function corner(a: XY, b: XY, c: XY, s: number) {
  const from = heading(a, b),
    to = heading(b, c),
    l = lane(a, b),
    r = lane(b, c);
  const t = clamp(0.5 + s / (2 * radius)),
    q = 1 - t;
  const x = Math.cos(from),
    y = Math.sin(from),
    X = Math.cos(to),
    Y = Math.sin(to);
  const start = { x: b.x - radius * x - y * l, y: b.y - radius * y + x * l };
  const end = { x: b.x + radius * X - Y * r, y: b.y + radius * Y + X * r };
  const handle = 4 + Math.abs(wrap(to - from)) * 0.63;
  const blend = t * t * (3 - 2 * t);
  return {
    x:
      start.x +
      (end.x - start.x) * blend +
      3 * q * t * handle * (q * x - t * X),
    y:
      start.y +
      (end.y - start.y) * blend +
      3 * q * t * handle * (q * y - t * Y),
    a: Math.atan2(
      2 * t * q * (end.y - start.y) +
        handle * (q * (q - 2 * t) * y + t * (t - 2 * q) * Y),
      2 * t * q * (end.x - start.x) +
        handle * (q * (q - 2 * t) * x + t * (t - 2 * q) * X),
    ),
  };
}

// Sample the same curve used by the lane follower, then the first car
// lengths of the exit. A clear lane index alone misses parked players.
function clearTurn(b: Bot, exit: XY, actors: Actor[]) {
  const end = b.b0;
  const angle = heading(end, exit);
  if (Math.abs(wrap(angle - heading(b.a0, end))) > 2) return false;
  const margin = extent(b) + 2.7;
  const mouth = corner(b.a0, end, exit, radius);
  for (let s = -radius; s <= 16; s += 2) {
    const pos =
      s < radius
        ? corner(b.a0, end, exit, s)
        : {
            x: mouth.x + (s - radius) * Math.cos(angle),
            y: mouth.y + (s - radius) * Math.sin(angle),
          };
    if (actors.some((o) => o !== b && dist(pos, o) < margin)) return false;
  }
  return true;
}

export class Lanes {
  holds = new Map<string, Bot>();
  constructor(private random: () => number) {}
  advance(
    tick: number,
    bots: Bot[],
    staging: Actor[] = [],
    drivers: Actor[] = [],
  ) {
    const lines = new Map<string, Bot[]>();
    for (const b of bots) {
      if (b.target) continue;
      if (!b.next) {
        const q = graph.get(key(b.b0))!.filter((o) => dist(o, b.a0) > 0.1);
        b.next = q[Math.floor(this.random() * q.length)] || b.a0;
      }
      const k = segment(b.a0, b.b0);
      let row = lines.get(k);
      if (!row) lines.set(k, (row = []));
      row.push(b);
    }
    for (const [id, b] of this.holds)
      if (
        b.target ||
        (key(b.b0) !== id &&
          (key(b.a0) !== id ||
            b.u >= (setback.get(id)! >= 11.5 ? 8 : 4.6) + extent(b)))
      )
        this.holds.delete(id);
    const ordered = [...lines.values()];
    for (const row of ordered) row.sort((a, b) => b.u - a.u);
    ordered.sort((a, b) => b[0].wait - a[0].wait);
    for (const row of ordered) {
      for (const [i, b] of row.entries()) {
        const a = b.a0,
          end = b.b0,
          id = key(end);
        const len = dist(a, end),
          remaining = len - b.u,
          angle = heading(a, end);
        const v = speed(b);
        const leader = row[i - 1];
        let want = b.cruise;
        if (leader) {
          const free = leader.u - b.u - extent(b) - extent(leader) - 1.3;
          want = Math.min(
            want,
            Math.max(0, free * 0.91),
            Math.sqrt(Math.max(0, speed(leader) ** 2 + 9 * free)),
          );
        }
        // Stop for drivers waiting at a public grid. A stationary entrant must
        // not be shoved out of the gathering radius by through traffic.
        for (const p of staging) {
          const dx = p.x - b.x,
            dy = p.y - b.y;
          if (Math.abs(dx) > 34 || Math.abs(dy) > 34) continue;
          const f = dx * Math.cos(b.a) + dy * Math.sin(b.a);
          const side = dy * Math.cos(b.a) - dx * Math.sin(b.a);
          if (f <= 0 || Math.abs(side) > 2.55) continue;
          const free = Math.max(0, f - extent(b) - 3.8);
          want = Math.min(want, Math.sqrt(13 * free), free * 1.8);
        }
        // Sense closing distance along the lane, including a car cutting in.
        // Only use an empty outer lane on wide uninterrupted straights.
        const dx = Math.cos(angle),
          dy = Math.sin(angle),
          base = lane(a, end);
        const wide =
          (verge.get(segment(a, end)) ?? 0) >= 6.35 &&
          remaining > 24 &&
          b.u > 12 &&
          b.car !== 8;
        let pull = false,
          clear = wide,
          limit = want,
          outer = want;
        for (const p of drivers) {
          const x = p.x - b.x,
            y = p.y - b.y;
          if (Math.abs(x) > 42 || Math.abs(y) > 42) continue;
          const f = x * dx + y * dy,
            side = (p.y - a.y) * dx - (p.x - a.x) * dy - base;
          const along = p.vx * dx + p.vy * dy,
            across = p.vy * dx - p.vx * dy;
          if (Math.abs(side - 2.92) < 2.3 && f > -14 && f < 25) clear = false;
          if (f <= 0 || f > 40) continue;
          const dt = clamp(f / Math.max(1, v - along), 0, 0.54);
          const free = Math.max(0, f - extent(b) - 3.55);
          const safe = Math.min(
            Math.sqrt(Math.max(0, along) ** 2 + 12 * free),
            free * 1.35,
          );
          if (Math.abs(side - 2.92) < 2.22) outer = Math.min(outer, safe);
          if (Math.abs(side) > 2.15 && Math.abs(side + dt * across) > 1.92)
            continue;
          if (
            Math.abs(side) < 0.64 &&
            f < 22 &&
            Math.abs(along) < 0.6 &&
            Math.abs(across) < 0.5
          )
            pull = true;
          limit = Math.min(limit, safe);
        }
        if (pull && clear) b.bypass = tick + 105;
        const target = (b.bypass ?? 0) > tick && remaining > 15 ? 2.92 : 0;
        b.shoulder =
          (b.shoulder ?? 0) + clamp(target - (b.shoulder ?? 0), -0.035, 0.035);
        want = Math.min(
          want,
          b.shoulder < 2.43 ? limit : want,
          b.shoulder > 0.46 ? outer : want,
        );
        const line =
          remaining - (stopLine(a, end) ?? setback.get(id) ?? 5.25) - extent(b);
        const red =
          signals.has(id) &&
          !green(tick, Math.abs(end.x - a.x) > Math.abs(end.y - a.y));
        // If the signal will change before the stop line, brake while
        // there is still sufficient room. Committed cars clear the junction.
        const ticksLeft = 480 - (tick % 480);
        const closing =
          signals.has(id) &&
          !red &&
          ticksLeft < 65 &&
          line > (v * v) / 13 + 0.5 &&
          line < 26 &&
          line > (v * ticksLeft) / 60;
        // A blocked approach can stop after reserving on the way in. Give
        // cross traffic its turn only while the bumper is still behind the line.
        const yielding = line >= -0.01 && v < 0.15 && want < 0.15;
        if (yielding && this.holds.get(id) === b) this.holds.delete(id);
        const occupied = this.holds.get(id);
        let next = b.next!;
        let far = lines.get(segment(end, next))?.at(-1);
        // Only a stopped queue leader may reconsider a blocked exit, before
        // entering and after a full signal cycle. Never divert a pursuit.
        if (
          b.wait >= 960 &&
          b.wait % 60 === 0 &&
          !leader &&
          v < 0.15 &&
          line >= -0.01 &&
          line < 1.25 &&
          !red &&
          !closing &&
          !occupied &&
          !yielding &&
          far &&
          far.u < 10 + extent(b) &&
          far.wait >= 480 &&
          !b.police
        ) {
          const actors = [...bots, ...staging, ...drivers].filter(
            (o) => dist(o, end) < 24,
          );
          const exit = graph
            .get(id)!
            .find(
              (o) =>
                key(o) !== key(next) &&
                key(o) !== key(a) &&
                (lines.get(segment(end, o))?.at(-1)?.u ?? Infinity) >=
                  10 + extent(b) &&
                clearTurn(b, o, actors),
            );
          if (exit) {
            b.next = next = exit;
            far = lines.get(segment(end, next))?.at(-1);
          }
        }
        const turn = wrap(heading(end, next) - angle);
        const cannotEnter =
          yielding ||
          red ||
          closing ||
          (occupied && occupied !== b) ||
          (far && far.u < 10 + extent(b));
        if (remaining < 44 && occupied !== b) {
          // Reserve the crossing before the last possible braking point.
          const braking = (v * v) / 18 + 0.32;
          if (cannotEnter && line >= -0.01) {
            want = Math.min(
              want,
              Math.sqrt(10 * Math.max(0, line)),
              Math.max(0, line * 60),
            );
          } else if (line < Math.max(1.25, braking) && !occupied) {
            this.holds.set(id, b);
          }
        }
        if (remaining < 23 && Math.abs(turn) > 0.38)
          want = Math.min(
            want,
            Math.sqrt(36 + 8 * Math.max(0, remaining - radius)),
          );
        if (
          b.prev &&
          b.u < radius &&
          Math.abs(wrap(angle - heading(b.prev, a))) > 0.38
        )
          want = Math.min(want, 6.3);
        if (b.police && tick % 5400 < 105 && b.u < 10 && !b.prev) want = 0;
        b.wait = want < 0.15 ? b.wait + 1 : 0;
        const speedNow = clamp(want, Math.max(0, v - 0.17), v + 0.074);
        b.u += speedNow / 60;
        const side = base + b.shoulder;
        const pos =
          b.u > len - radius
            ? corner(a, end, next, b.u - len)
            : b.prev && b.u < radius
              ? corner(b.prev, a, end, b.u)
              : {
                  x: a.x + Math.cos(angle) * b.u - Math.sin(angle) * side,
                  y: a.y + Math.sin(angle) * b.u + Math.cos(angle) * side,
                  a: angle,
                };
        const yaw = wrap(pos.a - b.a);
        b.steer = clamp(yaw * 22, -1, 1);
        b.a = wrap(b.a + clamp(yaw, -0.07, 0.07));
        // Bound lane recovery after an interrupted pursuit.
        const k = Math.min(
          1,
          (0.075 + speedNow * 0.024) / Math.max(0.001, dist(b, pos)),
        );
        b.x += (pos.x - b.x) * k;
        b.y += (pos.y - b.y) * k;
        b.vx = speedNow * Math.cos(b.a);
        b.vy = speedNow * Math.sin(b.a);
        b.keys =
          (speedNow < v - 0.01 || want < 0.15 ? 2 : 0) |
          (remaining < 23 && Math.abs(turn) > 0.38
            ? turn > 0
              ? 1024
              : 512
            : 0);
        if (b.u >= len) {
          b.prev = a;
          b.a0 = end;
          b.b0 = next;
          b.u -= len;
          b.next = undefined;
          b.wait = 0;
        }
      }
    }
  }
}
