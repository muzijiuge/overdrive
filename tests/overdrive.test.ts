import { test } from "node:test";
import assert from "node:assert/strict";
import { Traffic, assignment } from "../apps/server/traffic";
import { World } from "../apps/server/world";
import { Store } from "../apps/server/store";
import { roads, dist, stopLine } from "../packages/map-data";
import { cars } from "../packages/game-data";
import { body, step, speed } from "../packages/physics";
import { heatAt, pursuitTier } from "../packages/game-data/pursuit";
import { intersection, reach } from "../apps/client/art/occlusion";
test("32 waterfront arrivals have separate positions and no initial collisions", () => {
  const w = new World(new Store(":memory:"));
  const drivers = Array.from({ length: 32 }, (_, i) =>
    w.enter("", "起步" + i, [0, 2, 5][i % 3], () => {}),
  );
  const positions = drivers.map((p) => ({ ...p.car }));
  for (let i = 0; i < 10; i++) w.advance();
  for (const [i, p] of drivers.entries()) {
    assert(dist(positions[i], p.car) < 0.1, "spawn overlap " + i);
    assert(
      drivers.every((q) => q === p || dist(p.car, q.car) > 4.25),
      "clearance " + i,
    );
  }
});
function play() {
  const w = new World(new Store(":memory:"));
  const p = w.enter("", "暮色", 2, () => {});
  return { w, p };
}
test("beam drops at the nearest solid, correct face receives the light", () => {
  const { p } = play();
  const wall = { type: "shed", x: 9, y: 0, w: 2, d: 8, h: 4, n: 1 };
  const light = new Map();
  p.car.a = 0;
  assert.equal(intersection(7, 0, 1, 0, 1, 1), 6);
  assert.equal(intersection(-2, 0, 1, 0, 1, 1), Infinity);
  assert.equal(intersection(3, 2, 1, 0, 1, 1), Infinity);
  const open = reach(p.car, 1, [wall], [], light, 0.7);
  assert(Math.abs(light.get(wall)[0].x + 1) < 0.001);
  light.clear();
  const blocker = { ...p.car, x: 5, y: 0.65 };
  const cut = reach(p.car, 1, [wall], [blocker], light, 0.7);
  assert(cut < open / 2 && !light.size);
  blocker.id = "ghost";
  assert.equal(reach(p.car, 1, [wall], [blocker], light, 0.7), open);
});
test("sustained speed demands observation, all five tiers release the same patrols on escape", () => {
  const { p, w } = play(),
    t = w.traffic;
  const police = t.bots.filter((o) => o.police).slice(0, 5);
  t.bots = police;
  const start = p.user.cash;
  Object.assign(p.car, body({ x: 60, y: 12 }, 0), { vx: 60 });
  police.forEach((o, i) => Object.assign(o, body({ x: 35 - i * 7, y: 12 }, 0)));
  let tick = 0;
  const seen = new Set<number>();
  const run = (steps: number) => {
    for (let i = 0; i < steps; i++) {
      t.enforce(++tick, p, () => assert.fail("arrest"));
      if (p.heat) seen.add(p.heat);
    }
  };
  run(5600);
  assert.deepEqual([...seen], [1, 2, 3, 4, 5]);
  assert.equal(police.filter((b) => b.target === p.id).length, 5);
  assert.equal(new Set(police.map((b) => b.unit)).size, 5);
  const lead = police.find((b) => b.unit === 3)!;
  const dest = assignment(lead, p, 46);
  assert.equal(dest.x, 96);
  assert.equal(dest.y, 12);
  for (const b of police) b.x -= 300;
  const before = p.elapsed;
  run(125);
  assert.equal(p.law, "搜索");
  assert.equal(p.search, 895);
  p.car.x = 85;
  run(500);
  assert.equal(p.elapsed, before);
  assert.equal(assignment(lead, p, 500).x, 60);
  police[0].x = 70;
  run(1);
  assert.equal(p.law, "追逐");
  assert.equal(p.heat, 5);
  police[0].x = -200;
  p.car.vx = 0;
  run(1021);
  assert.equal(p.law, "");
  assert.equal(p.user.cash, start + 1800);
  assert.equal(p.user.stats.escaped, 1);
  assert(police.every((b) => !b.target && !b.siren && !b.unit));
  run(240);
  assert.equal(p.user.cash, start + 1800);
});
test("fines never exceed 800 CR, tiers cap and the garage survives", () => {
  assert.equal(heatAt(1e8), 5);
  assert.equal(pursuitTier(4).seconds, 13);
  const { w, p } = play(),
    cash = p.user.cash;
  Object.assign(p, { heat: 5, elapsed: 6700, law: "追逐", keys: 256 });
  const b = w.traffic.bots[0];
  w.traffic.bots = [b];
  Object.assign(b, { x: 20, y: 0, target: p.id });
  let n = 0;
  for (let t = 1; t < 124; t++) w.traffic.enforce(t, p, () => n++);
  assert.equal(n, 1);
  assert.equal(p.user.cash, cash - 800);
  assert(p.user.garage[2]);
});
test("approach a parked driver, pass on an open boulevard, yield with a blocked outer lane", () => {
  for (const blocked of [false, true]) {
    const traffic = new Traffic(),
      bot = traffic.bots[1];
    const r = roads.find((r) => r.a.x === -696 && r.a.y === 12)!;
    Object.assign(bot, body({ x: r.a.x + 30, y: 13.94 }, 0), {
      u: 30,
      a0: r.a,
      b0: r.b,
      vx: 9,
    });
    const { p, w } = play();
    Object.assign(p.car, body({ x: r.a.x + 60, y: 13.94 }, 0));
    const near = w.enter("", "等风", 0, () => {});
    Object.assign(near.car, body({ x: r.a.x + 60, y: 16.86 }, 0));
    traffic.bots = [bot];
    let gap = Infinity;
    for (let i = 1; i < 560; i++) {
      traffic.step(i, blocked ? [p, near] : [p]);
      gap = Math.min(gap, dist(p.car, bot));
    }
    assert(gap > 2.4, "closest approach " + gap);
    if (blocked)
      assert(
        bot.x < p.car.x - 4 && speed(bot) < 0.2,
        "must yield on blocked lane",
      );
    else
      assert(
        bot.x > p.car.x + 10 && Math.abs(bot.y - 13.94) < 0.1,
        "pass then merge",
      );
  }
});
for (const [label, offset, vx] of [
  ["stopped short of the line", -0.5, 0],
  ["braking to a stop after reserving", -0.5, 1.1],
  ["already across the line", 0.5, 0],
] as const)
  test("waterfront junction priority when " + label, () => {
    const traffic = new Traffic();
    const [east, south] = traffic.bots.slice(1, 3);
    traffic.bots = [east, south];
    const junction = { x: 310, y: 12 };
    const exit = { x: 486, y: 12 };
    const west = { x: 245, y: 12 };
    const north = { x: 310, y: -88 };
    const line = stopLine(west, junction)! + 2.25;
    const committed = offset > 0;
    const x = junction.x - line + offset;
    Object.assign(east, body({ x, y: 13.94 }, 0), {
      a0: west,
      b0: junction,
      next: exit,
      u: x - west.x,
      vx,
    });
    Object.assign(south, body({ x: 308.06, y: -2 }, Math.PI / 2), {
      a0: north,
      b0: junction,
      next: exit,
      u: -2 - north.y,
    });
    const { p } = play();
    Object.assign(p.car, body({ x: x + 5.6, y: 13.94 }, 0));
    // The car ahead blocks only the eastbound lane. The southbound car
    // can turn east without touching either stopped vehicle.
    for (let t = 0; t < 960; t++) {
      traffic.step(t, committed || t < 600 ? [p] : []);
      if (!committed) assert(east.x <= junction.x - line + 0.01);
      assert(dist(south, p.car) > 4.5);
      if (t < 480) assert(south.a0 === north, "no red light crossing");
    }
    assert.equal(south.a0, committed ? north : junction);
    for (let t = 960; t < 1320; t++) traffic.step(t, []);
    assert(east.a0 === junction, "traffic must resume once the lane clears");
  });
for (const mode of [
  "persistent",
  "transient",
  "both blocked",
  "patrol",
] as const)
  test("south quay exit queue: " + mode, () => {
    const traffic = new Traffic();
    const [south, east] = traffic.bots.slice(2, 4);
    traffic.bots = [south, east];
    const north = { x: 24, y: -88 },
      quay = { x: 24, y: 12 };
    const destination = { x: 96, y: 12 };
    const line = stopLine(north, quay)! + 2.25;
    Object.assign(south, body({ x: 22.06, y: quay.y - line }, Math.PI / 2), {
      a0: north,
      b0: quay,
      u: 100 - line,
      next: destination,
      police: mode === "patrol",
    });
    Object.assign(east, body({ x: 33, y: 13.94 }, 0), {
      a0: quay,
      b0: destination,
      u: 9,
      next: { x: 170, y: 12 },
    });
    const { p, w } = play();
    Object.assign(p.car, body({ x: 38.6, y: 13.94 }, 0));
    const west = w.enter("", "西侧停车", 0, () => {});
    Object.assign(west.car, body({ x: 14, y: 10.06 }, Math.PI));
    for (let t = 0; t < 1920; t++) {
      const drivers =
        mode === "both blocked"
          ? [p, west]
          : mode === "transient" && t >= 300
            ? []
            : [p];
      const { x, y } = south;
      traffic.step(t, drivers);
      assert(dist(south, { x, y }) < 0.4, "no jumping between lanes");
      assert(dist(south, east) > 4.5);
      if (south.a0 === north && (t < 1440 || mode !== "persistent"))
        assert.deepEqual(south.next, destination);
      if (
        (mode === "persistent" && t < 1440) ||
        mode === "both blocked" ||
        mode === "patrol"
      )
        assert(south.y <= quay.y - line + 0.01, "wait behind the stop line");
      if (south.a0 === quay && south.u > 8) break;
    }
    if (mode === "both blocked" || mode === "patrol")
      assert.equal(south.a0, north);
    else {
      assert.equal(south.a0, quay);
      assert(south.u > 8, "rear must clear the junction");
      assert.deepEqual(
        south.b0,
        mode === "persistent" ? { x: -29, y: 12 } : destination,
      );
    }
  });
test("wet and dry handbrake catches across the entire garage, finite grip under load", () => {
  for (const wet of [false, true])
    for (const spec of cars) {
      const p = { ...body({ x: 24, y: 9 }, 0), vx: 31 };
      let peak = 0;
      for (let i = 0; i < 39; i++) {
        step(p, 25, spec, wet);
        peak = Math.max(
          peak,
          Math.atan2(
            p.slip,
            Math.max(1, p.vx * Math.cos(p.a) + p.vy * Math.sin(p.a)),
          ),
        );
      }
      assert(peak > 0.3 && peak < 0.88, "slip " + spec.name + " " + peak);
      const start = p.slip;
      for (let i = 0; i < 24; i++) step(p, i < 12 ? 5 : 1, spec, wet);
      assert(
        p.slip < start * 0.42 && Number.isFinite(speed(p)),
        spec.name + " recovery",
      );
    }
});
