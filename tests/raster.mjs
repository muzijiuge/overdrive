// Replay isolated mixed-city snapshots with a fresh GPU process for each pass.
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
if (!process.argv[2])
  throw Error("Usage: npm run raster -- path/to/scene.json");
const source = readFileSync(process.argv[2]);

const dawn = process.argv.includes("--dawn");
const ref = process.argv.indexOf("--reference");
if (ref >= 0 && !process.argv[ref + 1])
  throw Error("Missing reference directory");
const modes = dawn
  ? ["dry", "night", "wet", "dry"]
  : ref >= 0
    ? ["reference", "current", "no-wall-light", "current", "reference"]
    : ["current", "no-wall-light", "current"];
for (const mode of modes) {
  const root = resolve(mode === "reference" ? process.argv[ref + 1] : ".");
  const server = await createServer({
    root: resolve(root, "apps/client"),
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: {
      host: "127.0.0.1",
      port: 17529,
      strictPort: true,
      fs: { allow: [root] },
    },
    plugins: [
      {
        name: "isolate-render-pass",
        enforce: "pre",
        transform(code, id) {
          if (mode !== "no-wall-light" || !id.endsWith("/scene.ts")) return;
          if (!code.includes("bounce.get(o)"))
            throw Error("Scene hooks changed: update raster controls");
          return code.replace("bounce.get(o)", "undefined");
        },
      },
    ],
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({
      channel: process.env.BROWSER || "chrome",
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 810 },
    });
    await page.route("**/replay", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: "<style>@font-face{font-family:fusion;src:url(/fonts/fusion.woff2)}body{margin:0}canvas{width:100vw;height:100vh;image-rendering:pixelated}</style><canvas></canvas>",
      }),
    );
    await page.route("**/scene.json", (r) =>
      r.fulfill({ contentType: "application/json", body: source }),
    );
    await page.goto(server.resolvedUrls.local[0] + "replay");
    const result = await page.evaluate(
      async ({ dawn, mode }) => {
        const { Scene } = await import("/scene.ts");
        const { preload } = await import("/art/stack.ts");
        const [states] = await Promise.all([
          fetch("/scene.json").then((r) => r.json()),
          preload(),
          document.fonts.load("12px fusion"),
        ]);
        if (!states.some((s) => s.tick > 3000))
          throw Error("Incomplete scene recording");
        const next = () => new Promise((r) => requestAnimationFrame(r));
        let last = await next(),
          peak = 0,
          at = 0,
          count = 0,
          startupPeak = 0;
        const scene = new Scene(document.querySelector("canvas"));
        let time = 0;
        performance.now = () => time;
        // Use identical traffic in every pass. Only the lighting clock and
        // wet-road switch change. Tick 1590 samples the light of tick 28590.
        const replay = dawn ? states.slice(0, 650) : states;
        for (const s of replay) {
          if (dawn) {
            s.hour =
              mode === "night" ? 4 : (21.5 + (s.tick + 27000) / 3600) % 24;
            s.rain = mode === "wet";
          }
          time = (s.tick * 1000) / 60;
          scene.draw(s, s.me, { zoom: 1, low: false, follow: false });
          const t = await next();
          if (s.tick <= 900) startupPeak = Math.max(startupPeak, t - last);
          else {
            if (t - last > 34) count++;
            if (t - last > peak) {
              peak = t - last;
              at = s.tick;
            }
          }
          last = t;
        }
        return { frames: replay.length, startupPeak, count, peak, at };
      },
      { dawn, mode },
    );
    console.log(mode, result);
  } finally {
    await browser?.close();
    await server.close();
  }
}
