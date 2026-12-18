// Disposable test process. No seed command, diagnostic route or clock changes
// are exposed to game clients. The parent has to supply a fresh fixture path.
import assert from "node:assert/strict";
import { body, speed } from "../packages/physics/index.ts";
import { places, dist, key } from "../packages/map-data/index.ts";
import { startFor, waveTicks } from "./mixed-drivers.mjs";

assert(process.send && /^test-results\/mixed-\d+$/.test(process.env.DATA_DIR));
process.env.HOST = "127.0.0.1";
process.on("disconnect", () => process.exit());
const { world, server } = await import("../apps/server/index.ts");
if (!server.listening) await new Promise((r) => server.once("listening", r));
process.send({ ready: true });

const stats = {
  grids: [],
  simultaneousTicks: 0,
  highRaceTicks: 0,
  fourWantedTicks: 0,
  seeded: 0,
  assignments: {},
  maxAssigned: 0,
  searches: 0,
  reacquired: 0,
  boxedTicks: 0,
  boxedChases: 0,
  escaped: 0,
  busted: 0,
  queuePeak: 0,
  waitPeak: 0,
  longWaitCarSeconds: 0,
  slowTicks: [],
  weather: [],
  queueNode: null,
  peakHeapMiB: 0,
};
const sessions = new Map();
let drivers, origin;
function stage() {
  for (let i = 0; i < 16; i++) {
    const p = drivers[i],
      line = places[startFor(i)],
      dir = i < 8 ? -1 : 1;
    // Never move an active entrant or a wanted driver.
    if (p.race || p.law) continue;
    Object.assign(
      p.car,
      body(
        {
          x: line.x - dir * (18 + Math.floor((i % 8) / 2) * 5.6),
          y: line.y + (i % 2 ? 2 : -2),
        },
        dir > 0 ? 0 : Math.PI,
      ),
    );
  }
}
function chase() {
  for (let i = 0; i < 4; i++) {
    const p = drivers[16 + i];
    if (p.law || p.race) continue;
    const x = [-373, -665, -536, -572][i],
      y = [12, -406, -620, -1010][i] + 1.9;
    Object.assign(p.car, body({ x, y }, 0), { vx: 8 });
    Object.assign(p, {
      heat: 5,
      law: "追逐",
      elapsed: 6600,
      lastSeen: world.tick,
      sight: { x, y, vx: 8, vy: 0 },
      grace: 0,
    });
    sessions.set(p, {
      searching: false,
      boxed: false,
      escaped: p.user.stats.escaped,
      busted: p.user.stats.busted,
    });
    stats.seeded++;
  }
}
function observe(tick) {
  let high = 0;
  const squads = [];
  for (const [p, record] of sessions) {
    if (!p.law) {
      stats.escaped += p.user.stats.escaped - record.escaped;
      stats.busted += p.user.stats.busted - record.busted;
      sessions.delete(p);
      continue;
    }
    if (p.heat >= 4) high++;
    if (p.law === "搜索" && !record.searching) stats.searches++;
    if (p.law === "追逐" && record.searching) stats.reacquired++;
    record.searching = p.law === "搜索";
    if (p.boxed) {
      stats.boxedTicks++;
      if (!record.boxed) stats.boxedChases++;
      record.boxed = true;
    }
  }
  if (high === 4) stats.fourWantedTicks++;
  const running = new Set();
  for (const race of world.races.active.values()) {
    if (world.tick === race.go)
      stats.grids.push({
        id: race.id,
        start: race.start,
        end: race.end,
        go: world.tick - origin,
        size: race.total,
        entrants: race.drivers.map((p) => drivers.indexOf(p)),
      });
    if (world.tick >= race.go && race.total >= 2) running.add(race.start);
  }
  if (running.size >= 2) {
    stats.simultaneousTicks++;
    if (high >= 2) stats.highRaceTicks++;
  }
  if (tick % 60 !== 0) return;
  const bots = world.traffic.bots;
  if (high === 4) {
    for (const p of drivers.slice(16, 20)) {
      const assigned = bots.filter((b) => b.target === p.id);
      assert.equal(new Set(assigned.map((b) => b.unit)).size, assigned.length);
      assert(assigned.length <= 5);
      squads.push(assigned.length);
    }
    const pattern = squads.join("/");
    stats.assignments[pattern] = (stats.assignments[pattern] || 0) + 1;
    stats.maxAssigned = Math.max(
      stats.maxAssigned,
      squads.reduce((a, b) => a + b, 0),
    );
  }
  // Stopped unassigned bots in the last 44 m of an approach, grouped by junction.
  const queues = new Map();
  for (const b of bots) {
    if (b.target || speed(b) > 0.5 || !b.wait || dist(b, b.b0) > 44) continue;
    const id = key(b.b0);
    const n = (queues.get(id) || 0) + 1;
    queues.set(id, n);
    if (n > stats.queuePeak) {
      stats.queueNode = id;
      stats.queuePeak = n;
    }
    if (b.wait > 30 * 60) stats.longWaitCarSeconds++;
    if (b.wait > stats.waitPeak) {
      stats.waitPeak = b.wait;
      const hold = world.traffic.lanes.holds.get(id);
      const point = (o) => [
        Math.round(o.x * 10) / 10,
        Math.round(o.y * 10) / 10,
      ];
      stats.waitAt = {
        tick: world.tick,
        node: id,
        from: key(b.a0),
        bot: b.id,
        pos: point(b),
        exit: b.next && key(b.next),
        holder: hold?.id ?? null,
        nearby: bots
          .filter((o) => o !== b && dist(o, b.b0) < 24)
          .map((o) => ({
            bot: o.id,
            pos: point(o),
            wait: o.wait,
            from: key(o.a0),
            to: key(o.b0),
          })),
        drivers: world
          .active()
          .filter((p) => dist(p.car, b.b0) < 24)
          .map((p) => ({
            name: p.user.name,
            pos: point(p.car),
            phase: p.race?.phase,
          })),
      };
    }
  }
  stats.peakHeapMiB = Math.max(
    stats.peakHeapMiB,
    Math.round(process.memoryUsage().heapUsed / 1048576),
  );
}
const advance = world.advance.bind(world);
let previous;
world.advance = () => {
  if (origin === undefined || world.tick < origin) return advance();
  const begin = performance.now();
  const interval = begin - (previous ?? begin);
  previous = begin;
  const t = world.tick - origin;
  if (t % waveTicks === 0) stage();
  if ([18 * 60, 55 * 60].includes(t % waveTicks)) chase();
  advance();
  const step = performance.now() - begin;
  if ((interval > 34 || step > 16.67) && stats.slowTicks.length < 512)
    stats.slowTicks.push({ tick: world.tick, interval, step });
  if (stats.weather.at(-1)?.rain !== world.rain)
    stats.weather.push({ tick: world.tick, rain: world.rain });
  observe(t);
};
process.on("message", (kind) => {
  if (kind === "start") {
    const online = world.active();
    assert.equal(online.length, 32);
    drivers = Array.from({ length: 31 }, (_, i) =>
      online.find((p) => p.user.name === "Mix" + i),
    );
    assert(drivers.every(Boolean));
    // Let the normal first radio event open the waterfront route.
    origin = Math.max(903, world.tick + 30);
    process.send({ origin });
  } else if (kind === "sample" || kind === "finish") {
    // IPC and WebSocket delivery are independent. Put the sampling boundary
    // after this tick's awards on each script's ordered connection.
    if (kind === "finish")
      for (const p of drivers) p.send({ mixedEnd: world.tick });
    process.send({
      stats: {
        ...stats,
        tick: world.tick,
        online: world.active().length,
        ongoing: sessions.size,
        racers: drivers.slice(0, 16).map((p) => ({
          finishes: p.user.stats.races,
          wins: p.user.stats.wins,
        })),
      },
    });
  }
});
