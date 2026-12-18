// One production Chrome client, 31 independent WS drivers, separate simulation process.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
import { chromium } from "playwright-core";
import { drive, startFor, waveTicks } from "./mixed-drivers.mjs";
import { Decoder } from "../packages/protocol/delta.ts";

const recorder = process.env.MIXED_RECORD === "1" ? new Decoder() : null;
const recording = [];

const seconds = Number(process.env.MIXED_SECONDS ?? 1800);
const traceTick = Number(process.env.MIXED_TRACE_TICK ?? 0);
assert(
  Number.isSafeInteger(traceTick) &&
    (traceTick === 0 ||
      (traceTick >= 1200 && traceTick + 360 < 900 + seconds * 60)),
  "MIXED_TRACE_TICK must leave room for the capture window",
);
assert(
  Number.isInteger(seconds) && seconds >= 45 && seconds <= 7200,
  "MIXED_SECONDS must be 45..7200",
);
const folder = "test-results/mixed-" + Date.now();
mkdirSync(folder, { recursive: true });
console.log(folder);
const url = "http://127.0.0.1:17442";
const city = fork(new URL("./mixed-city.mjs", import.meta.url), [], {
  env: { ...process.env, PORT: "17442", DATA_DIR: folder },
  execArgv: ["--import", "tsx"],
  windowsHide: true,
});
const errors = [],
  results = [],
  peers = [];
let browser,
  origin,
  started,
  stopping = false,
  latest;
const watch = { frames: 0, bytes: 0, inputs: 0 };
const gaps = new Uint32Array(10001);
const slowSnapshots = new Map();
let maxScriptGap = 0,
  maxGap = 0,
  peakBytes = 0,
  slow = 0;
function message(command) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("city did not respond")),
      15000,
    );
    city.once("message", (data) => {
      clearTimeout(timer);
      resolve(data);
    });
    if (command) city.send(command);
  });
}
city.on("exit", (code) => {
  if (!stopping) errors.push("city exited " + code);
});
function receive(p, raw, m = JSON.parse(raw.toString())) {
  const now = performance.now();
  if (m.error) errors.push(m.error);
  if (!m.delta) return;
  const state = m.delta.base;
  p.online = state.online;
  p.ack = state.ack;
  if (p === watch) {
    latest = state;
    if (recorder) {
      const snapshot = recorder.unpack(m.delta);
      if (state.tick <= 3600) recording.push(JSON.stringify(snapshot));
    }
  }
  if (!started) return;
  const size = Buffer.byteLength(raw);
  if (p.last) {
    const gap = now - p.last;
    maxGap = Math.max(maxGap, gap);
    if (p !== watch) maxScriptGap = Math.max(maxScriptGap, gap);
    gaps[Math.min(10000, Math.round(gap * 10))]++;
    if (gap > 100) {
      slow++;
      // Group simultaneous delays across the clients by arriving tick.
      let event = slowSnapshots.get(state.tick);
      if (!event && slowSnapshots.size < 512) {
        event = { tick: state.tick, clients: 0, chromeMs: 0, scriptMs: 0 };
        slowSnapshots.set(state.tick, event);
      }
      if (event) {
        event.clients++;
        const field = p === watch ? "chromeMs" : "scriptMs";
        event[field] = Math.max(event[field], gap);
      }
    }
    if (state.tick <= p.lastTick) errors.push("non-monotonic snapshot");
  }
  p.lastTick = state.tick;
  p.last = now;
  p.frames++;
  p.bytes += size;
  peakBytes = Math.max(peakBytes, size);
  if (p === watch) return;
  const t = state.tick - origin;
  if (t < 0) return;
  const wave = Math.floor(t / waveTicks);
  if (wave !== p.wave) {
    p.wave = wave;
    p.started = false;
    p.leaving = false;
    p.joined = -100;
    p.bend = 0;
  }
  if (state.race && p.i < 16 && state.race.start !== startFor(p.i))
    errors.push("wrong starting line");
  // Late arrivals can start another event at the same line in one wave.
  if (state.race?.phase === "竞速") p.go = t - state.race.t;
  p.send({ kind: "input", id: ++p.inputs, value: drive(p, state, t) });
}
function connect(i) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url.replace("http", "ws") + "/city");
    const p = {
      ws,
      i,
      inputs: 0,
      frames: 0,
      bytes: 0,
      send: (m) => ws.send(JSON.stringify(m)),
    };
    peers.push(p);
    const timer = setTimeout(
      () => reject(Error("connection timeout " + i)),
      10000,
    );
    ws.on("error", (e) => {
      errors.push(e.message);
      reject(e);
    });
    ws.on("close", () => {
      if (!stopping) errors.push("disconnected " + i);
    });
    ws.on("open", () =>
      p.send({
        kind: "enter",
        name: "Mix" + i,
        token: "",
        car: i < 20 ? 2 : [0, 2, 5][i % 3],
      }),
    );
    ws.on("message", (raw) => {
      if (p.endTick !== undefined) return;
      const m = JSON.parse(raw.toString());
      if (m.mixedEnd !== undefined) {
        p.endTick = m.mixedEnd;
        return;
      }
      if (m.user) {
        if (p.user && m.user.stats.races > p.user.stats.races)
          p.reward = {
            cash: m.user.cash - p.user.cash,
            rep: m.user.rep - p.user.rep,
          };
        p.user = m.user;
        clearTimeout(timer);
        resolve();
      }
      if (m.sound === "win") {
        const solo = m.notice.startsWith("个人计时");
        const rank = solo ? 1 : Number(m.notice.match(/第 (\d+) 名/)?.[1]);
        const paid = m.notice.match(/\+(\d+) CR\s+\+(\d+) REP/);
        if (
          !paid ||
          p.reward?.cash !== Number(paid[1]) ||
          p.reward?.rep !== Number(paid[2])
        )
          errors.push("reward mismatch " + i);
        results.push({ i, go: p.go, solo, rank, notice: m.notice });
        p.reward = undefined;
      }
      receive(p, raw, m);
    });
  });
}
function percentile(q) {
  let n = gaps.reduce((a, b) => a + b, 0) * q;
  for (let i = 0; i < gaps.length; i++) if ((n -= gaps[i]) <= 0) return i / 10;
}
try {
  assert((await message()).ready);
  browser = await chromium.launch({ channel: process.env.BROWSER || "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 810 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("websocket", (ws) => {
    ws.on("framereceived", ({ payload }) => receive(watch, payload));
    ws.on("framesent", ({ payload }) => {
      if (started && JSON.parse(payload).kind === "input") watch.inputs++;
    });
    ws.on("close", () => {
      if (!stopping) errors.push("browser disconnected");
    });
  });
  if (traceTick || process.env.MIXED_PROFILE === "1")
    await page.addInitScript(() => {
      const events = (window.frameProfile = []);
      function record(type, start, ms, details) {
        if (events.length < 512) events.push({ type, start, ms, ...details });
      }
      for (const type of ["longtask", "long-animation-frame"]) {
        if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries())
            record(type, e.startTime, e.duration, {
              render: e.renderStart,
              scripts: e.scripts?.map((s) => [
                s.invoker,
                s.duration,
                s.sourceFunctionName,
              ]),
            });
        }).observe({ type });
      }
    });
  await page.goto(url);
  await page.getByLabel("车手昵称").fill("南堤观赛");
  await page.keyboard.press("Enter");
  await page.locator(".hud").waitFor();
  await page.keyboard.press("F3");
  await page.locator(".diag").waitFor();
  for (let i = 0; i < 31; i++) await connect(i);
  origin = (await message("start")).origin;
  const timeout = performance.now() + 25000;
  while ((latest?.tick ?? 0) < origin - 3) {
    if (errors.length || performance.now() > timeout)
      throw Error("start failed " + errors);
    await wait(10);
  }
  assert.equal(latest.online, 32);
  const tick0 = latest.tick;
  started = performance.now();
  await page.evaluate(() => {
    const diag = document.querySelector(".diag");
    let last = 0;
    window.sample = { frames: [], seen: [], cut: 0, stalls: [] };
    requestAnimationFrame(function record(t) {
      if (last) {
        window.sample.frames.push(t - last);
        window.sample.seen.push(Number(diag.dataset.visible));
        if (t - last > 34 && window.sample.stalls.length < 512) {
          window.sample.stalls.push({
            start: last,
            callback: performance.now(),
            tick: Number(diag.dataset.tick),
            ms: t - last,
            rain: diag.dataset.rain === "true",
            visible: Number(diag.dataset.visible),
          });
        }
      }
      last = t;
      requestAnimationFrame(record);
    });
  });
  const all = [watch, ...peers];
  const measure = (total = false) =>
    page.evaluate((total) => {
      const sample = window.sample;
      const from = total ? 0 : sample.cut;
      const frames = sample.frames.slice(from),
        seen = sample.seen.slice(from);
      sample.cut = sample.frames.length;
      if (!frames.length) return null;
      const fps = (frames.length * 1000) / frames.reduce((a, b) => a + b, 0);
      frames.sort((a, b) => a - b);
      seen.sort((a, b) => a - b);
      return {
        fps,
        frames: frames.length,
        p95: frames[Math.floor(frames.length * 0.95)],
        p99: frames[Math.floor(frames.length * 0.99)],
        long: frames.filter((x) => x > 34).length,
        max: frames.at(-1),
        visible: [
          seen[0],
          seen.reduce((a, b) => a + b, 0) / seen.length,
          seen.at(-1),
        ],
      };
    }, total);
  let next = 60,
    anchor,
    trace;
  while (performance.now() - started < seconds * 1000) {
    await wait(200);
    if (errors.length) throw Error(errors[0]);
    const elapsed = (performance.now() - started) / 1000;
    if (traceTick && !anchor && latest.tick >= traceTick - 240) {
      await browser.startTracing(page, {
        path: folder + "/trace.json",
        categories: [
          "gpu",
          "blink.user_timing",
          "devtools.timeline",
          "toplevel",
        ],
      });
      anchor = await page.evaluate(
        () => performance.mark("mixed-anchor").startTime,
      );
    }
    if (anchor && !trace && latest.tick >= traceTick + 300) {
      trace = await browser.stopTracing();
    }
    if (elapsed < next && elapsed < seconds) continue;
    next += 60;
    const { stats } = await message("sample");
    const summary = {
      elapsed,
      online: stats.online,
      hz: (stats.tick - tick0) / elapsed,
      grids: stats.grids.length,
      finishes: results.length,
      highRaceTicks: stats.highRaceTicks,
      seeded: stats.seeded,
      escaped: stats.escaped,
      busted: stats.busted,
      queue: stats.queuePeak,
      maxGap,
      maxScriptGap,
      render: await measure(),
    };
    console.log(JSON.stringify(summary));
    appendFileSync(folder + "/minutes.jsonl", JSON.stringify(summary) + "\n");
    assert(
      all.every((p) => p.online === 32 && performance.now() - p.last < 2000),
    );
  }
  const elapsed = (performance.now() - started) / 1000;
  const ticks = latest.tick - tick0;
  started = undefined;
  const { stats } = await message("finish");
  const deadline = performance.now() + 5000;
  while (peers.some((p) => p.endTick === undefined)) {
    if (performance.now() > deadline)
      throw Error("missing final WebSocket marker");
    await wait(10);
  }
  assert(peers.every((p) => p.endTick === stats.tick));
  const render = await measure(true);
  const network = {
    minAck: Math.min(...all.map((p) => p.ack)),
    maxScriptGap,
    hz: ticks / elapsed,
    minInputs: Math.min(...all.map((p) => p.inputs)),
    minSnapshotsPerSecond: Math.min(...all.map((p) => p.frames)) / elapsed,
    meanKiB: all.reduce((s, p) => s + p.bytes, 0) / 1024 / elapsed / 32,
    p95: percentile(0.95),
    p99: percentile(0.99),
    maxGap,
    slow,
    peakBytes,
  };
  const timeline = {
    profile: await page.evaluate(() => window.frameProfile),
    frames: await page.evaluate(() => window.sample.stalls),
    snapshots: [...slowSnapshots.values()],
  };
  if (traceTick) {
    assert(trace, "trace window not completed");
    const events = JSON.parse(trace.toString()).traceEvents;
    const marker = events.find((e) => e.name === "mixed-anchor");
    assert(marker, "trace clock anchor missing");
    const threads = new Map(
      events
        .filter((e) => e.name === "thread_name")
        .map((e) => [e.tid, e.args.name]),
    );
    // Chrome trace uses monotonic microseconds. Convert to the same clock
    // as the page's animation frames and PerformanceObserver entries.
    timeline.trace = events
      .filter((e) => e.dur > 16000 && e.ph === "X")
      .sort((a, b) => b.dur - a.dur)
      .slice(0, 100)
      .map((e) => ({
        thread: threads.get(e.tid),
        name: e.name,
        start: anchor + (e.ts - marker.ts) / 1000,
        ms: e.dur / 1000,
      }));
  }
  const report = { elapsed, render, network, stats, results, errors, timeline };
  writeFileSync(folder + "/report.json", JSON.stringify(report, null, 2));
  if (recorder)
    writeFileSync(folder + "/scene.json", "[" + recording.join(",") + "]");
  console.log({ render, network });
  assert.deepEqual(errors, []);
  assert.equal(stats.online, 32);
  assert(
    network.minAck > elapsed &&
      network.minInputs > elapsed &&
      network.minSnapshotsPerSecond > 17 &&
      network.hz > 55,
  );
  assert(render.frames > 0 && render.visible[2] >= 8);
  assert(
    stats.simultaneousTicks > 0 &&
      stats.highRaceTicks > 0 &&
      stats.fourWantedTicks > 0,
  );
  assert(stats.maxAssigned >= 16);
  assert.equal(stats.seeded, stats.busted + stats.escaped + stats.ongoing);
  const ranks = new Map(),
    entrants = new Set();
  for (const { go, i, rank, solo } of results) {
    const grid = stats.grids.find(
      (g) => g.go === go && g.start === startFor(i),
    );
    assert(grid?.entrants.includes(i), "finish without registration");
    assert.equal(solo, grid.size === 1);
    const entry = grid.id + "-" + i;
    assert(!entrants.has(entry), "duplicate finish");
    entrants.add(entry);
    if (!ranks.has(grid.id)) ranks.set(grid.id, new Set());
    const places = ranks.get(grid.id);
    assert(
      rank > 0 && rank <= grid.size && !places.has(rank),
      "duplicate or invalid rank " + grid.id,
    );
    places.add(rank);
  }
  for (const places of ranks.values()) {
    assert.equal(Math.max(...places), places.size, "missing finish position");
  }
  for (const [i, p] of stats.racers.entries()) {
    const wins = results.filter((r) => r.i === i);
    assert.equal(p.finishes, peers[i].user.stats.races);
    assert.equal(p.wins, peers[i].user.stats.wins);
    assert.equal(p.finishes, wins.length);
    assert.equal(p.wins, wins.filter((r) => !r.solo && r.rank === 1).length);
  }
  const full = stats.grids.filter((g) => g.size === 8);
  assert(
    full.some((a) =>
      full.some(
        (b) =>
          a.start !== b.start &&
          Math.floor(a.go / waveTicks) === Math.floor(b.go / waveTicks),
      ),
    ),
    "missing paired full grids",
  );
  for (const start of [3, 7]) {
    assert(
      results.some((r) => startFor(r.i) === start && !r.solo && r.rank === 1),
      "missing winner " + start,
    );
  }
  console.log("MIXED PASS", folder);
} finally {
  stopping = true;
  for (const p of peers) p.ws.terminate();
  city.kill();
  await browser?.close();
}
