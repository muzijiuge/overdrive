// Compare the game framebuffer at identical camera, weather and sample times.
// The reference needs only apps/client (including public) and packages.
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";

if (!process.argv[2]) throw Error("Usage: npm run pixels -- <reference root>");
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
});
async function capture(path) {
  const root = resolve(path);
  const server = await createServer({
    root: resolve(root, "apps/client"),
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: {
      host: "127.0.0.1",
      port: 17527,
      strictPort: true,
      fs: { allow: [root] },
    },
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 810 },
  });
  try {
    await server.listen();
    await page.route("**/pixels", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: "<style>@font-face{font-family:fusion;src:url(/fonts/fusion.woff2)}</style><canvas></canvas>",
      }),
    );
    await page.goto(server.resolvedUrls.local[0] + "pixels");
    return await page.evaluate(async () => {
      const { Scene } = await import("/scene.ts");
      const { preload } = await import("/art/stack.ts");
      await Promise.all([preload(), document.fonts.load("12px fusion")]);
      const el = document.querySelector("canvas");
      let time = 1000;
      performance.now = () => time;
      const frames = {};
      for (const [name, x, y, number, hour, rain, turn] of [
        ["mart", 0, 0, 6, 22, true, 0],
        ["dawn", 0, 0, 6, 5.445, false, 0],
        ["sunrise", 0, 0, 6, 6.1, false, 0],
        ["coast", 274, 12, 1, 14, false, 0.61],
        ["city", 165, -620, 1, 19, true, Math.PI],
        ["night", -402, -408, 1, 21, false, 0],
        ["port", 790, -411, 1, 18, true, -0.8],
        ["bridge", 351, -406, 1, 12, false, 0.16],
        ["convoy", 249, 12, 32, 21, true, 0],
        ["traffic", 41, 12, 32, 16, false, 0],
        ["lights", 0, 0, 8, 22, true, 0],
        ["dusk", 274, 12, 8, 17.4, false, -0.27],
        ["day", 165, -620, 8, 12, false, 0],
      ]) {
        const scene = new Scene(el);
        const cars = Array.from({ length: number }, (_, i) => ({
          id: String(i),
          name: "车" + i,
          car: i % 6,
          m: [i % 8, i % 3, i % 3, i % 3, i % 3, ...Array(7).fill(0)],
          x,
          y,
          a: 0,
          steer: 0,
          keys: 1,
          hit: 0,
          slip: 0,
          vx: 0,
          vy: 0,
          tank: 1,
        }));
        if (number === 8) {
          // Exercise both indicator phases, brake lights, high beams, neon,
          // a police car and a ghost alongside ordinary vehicles.
          for (const [i, car] of cars.entries()) {
            car.keys = [1, 2, 64, 512, 1024, 1, 66, 33][i];
            car.m[5] = i % 3;
            car.hazard = i === 5;
          }
          Object.assign(cars[6], { car: 9, id: "p6", siren: true });
          cars[7].id = "ghost";
        }
        const state = {
          tick: 360,
          hour,
          rain,
          others: cars.slice(1),
          feature: { start: 3, end: 4, closes: 840, count: 5, bonus: 200 },
        };
        for (let j = 0; j < 9; j++) {
          time += 45;
          state.tick += 3;
          for (const [i, o] of cars.entries()) {
            o.x = x + Math.floor(i / 4) * 5.7 + j * (number === 32 ? 1.9 : 0);
            o.y = y + (i % 4) * 3;
            o.vx = number === 32 ? 42 : 0;
            o.a = turn ? -Math.PI / 2 - turn - j * 0.17 : i * 0.11 + j * 0.015;
            o.steer = Math.sin(i + j * 0.1);
          }
          if (!j) {
            scene.x = x;
            scene.y = y;
            scene.a = turn || -0.17;
          }
          scene.draw(state, cars[0], { zoom: 1, low: false, follow: !!turn });
          if (number === 32 && scene.visiblePlayers !== number)
            throw Error("Offscreen fleet");
          if (j === 0 || j === 8) frames[name + "-" + j] = el.toDataURL();
        }
      }
      return frames;
    });
  } finally {
    await page.close();
    await server.close();
  }
}
try {
  const ref = await capture(process.argv[2]),
    next = await capture(".");
  const page = await browser.newPage();
  const stats = await page.evaluate(
    async ([a, b]) => {
      const pixels = async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const c = canvas.getContext("2d");
        c.drawImage(img, 0, 0);
        return new Uint32Array(
          c.getImageData(0, 0, img.width, img.height).data.buffer,
        );
      };
      const result = {};
      for (const name of Object.keys(a)) {
        if (a[name] === b[name]) continue;
        const left = await pixels(a[name]),
          right = await pixels(b[name]);
        if (left.length !== right.length)
          throw Error("Frame dimensions changed");
        let count = 0,
          max = 0,
          aboveOne = 0;
        for (let i = 0; i < left.length; i++) {
          if (left[i] === right[i]) continue;
          count++;
          let delta = 0;
          for (let k = 0; k < 32; k += 8)
            delta = Math.max(
              delta,
              Math.abs(((left[i] >>> k) & 255) - ((right[i] >>> k) & 255)),
            );
          max = Math.max(max, delta);
          if (delta > 1) aboveOne++;
        }
        if (count) result[name] = { count, max, aboveOne };
      }
      return result;
    },
    [ref, next],
  );
  console.log(Object.keys(ref).length, "sampled frames", stats);
  const different = Object.keys(stats);
  if (different.length) {
    mkdirSync("test-results/pixels", { recursive: true });
    for (const name of different)
      for (const [suffix, data] of [
        ["before", ref],
        ["after", next],
      ])
        writeFileSync(
          "test-results/pixels/" + name + "-" + suffix + ".png",
          Buffer.from(data[name].split(",")[1], "base64"),
        );
    throw Error("Framebuffer mismatch: " + different.join(", "));
  }
  console.log(Object.keys(ref).length, "identical frames");
} finally {
  await browser.close();
}
