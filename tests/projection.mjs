// Compare the projector with a saved client, outside Scene's draw cache.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

if (!process.argv[2])
  throw Error("Pass the reference root containing apps/client and packages");
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
});
async function capture(path) {
  const root = resolve(path);
  const server = await createServer({
    configFile: false,
    root: resolve(root, "apps/client"),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: {
      host: "127.0.0.1",
      port: 17528,
      strictPort: true,
      fs: { allow: [root] },
    },
  });
  const page = await browser.newPage();
  try {
    await server.listen();
    await page.route("**/projection", (r) =>
      r.fulfill({ contentType: "text/html", body: "<canvas></canvas>" }),
    );
    await page.goto(server.resolvedUrls.local[0] + "projection");
    const results = await page.evaluate(async () => {
      const { preload, vehicle } = await import("/art/stack.ts");
      const { project } = await import("/art/volume.ts");
      await preload();
      const dst = document.querySelector("canvas");
      dst.width = dst.height = 116;
      const c = dst.getContext("2d", { willReadFrequently: true });
      const turns = [],
        spins = [];
      for (let id = 0; id < 6; id++) {
        for (let wing = 0; wing < 3; wing++) {
          const parts = [
            (id + wing) % 8,
            wing,
            wing,
            wing,
            wing,
            ...Array(7).fill(0),
          ];
          const stack = vehicle(id, parts);
          for (let k = 0; k < 256; k++) {
            const angle = ((k - 128) * Math.PI) / 128;
            const pose = {
              wheel: k % 16,
              steer: wing ? (k % 5) - 2 : 0,
              roll: wing ? (k % 3) - 1 : 0,
              pitch: wing ? (wing === 1 ? -1 : 1) : 0,
              lit: (k % 7) - 2,
            };
            turns.push(() => project(stack, id, parts, angle, pose, dst));
            if (k % 16 === 0)
              for (let wheel = 0; wheel < 16; wheel++) {
                const rolling = { ...pose, wheel };
                spins.push(() =>
                  project(stack, id, parts, angle, rolling, dst),
                );
              }
          }
        }
      }
      // Separate rapidly changing views from repeated wheel animation.
      // A cache that helps one workload can slow the other down.
      const time = (draws) => {
        for (let i = 0; i < draws.length; i += 8) draws[i]();
        const start = performance.now();
        for (const draw of draws) draw();
        return Math.round(performance.now() - start);
      };
      const turnsMs = time(turns),
        spinsMs = time(spins);
      const frames = turns.concat(spins);
      // Readback and hashing stay outside the timed passes.
      const hashes = [];
      const bytes = 116 * 116 * 4;
      const batch = new Uint8Array(64 * bytes);
      for (const [i, draw] of frames.entries()) {
        draw();
        batch.set(c.getImageData(0, 0, 116, 116).data, (i % 64) * bytes);
        if (i % 64 === 63 || i === frames.length - 1)
          hashes.push(
            Array.from(
              new Uint8Array(
                await crypto.subtle.digest(
                  "SHA-256",
                  batch.subarray(0, ((i % 64) + 1) * bytes),
                ),
              ),
            ).join("-"),
          );
      }
      return { hashes, turnsMs, spinsMs, count: frames.length };
    });
    console.log(path, { turnsMs: results.turnsMs, spinsMs: results.spinsMs });
    return results;
  } finally {
    await page.close();
    await server.close();
  }
}
try {
  const before = await capture(process.argv[2]),
    after = await capture(".");
  assert.equal(before.count, 9216);
  assert.equal(before.count, after.count);
  assert.equal(before.hashes.length, after.hashes.length);
  for (let i = 0; i < after.hashes.length; i++)
    assert.equal(
      after.hashes[i],
      before.hashes[i],
      "Projection mismatch at group " + i,
    );
  console.log(after.count, "matching RGBA frames");
} finally {
  await browser.close();
}
