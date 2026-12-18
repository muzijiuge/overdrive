// Render the same six cars through two complete client snapshots.
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { resolve } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";

if (!process.argv[2])
  throw Error("Pass a reference root containing apps/client and packages");
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
});

async function sample(path) {
  const root = resolve(path);
  const server = await createServer({
    configFile: false,
    root: resolve(root, "apps/client"),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: "127.0.0.1", port: 0, fs: { allow: [root] } },
  });
  const page = await browser.newPage();
  try {
    await server.listen();
    await page.route("**/vehicle-review", (r) =>
      r.fulfill({ contentType: "text/html", body: "<canvas></canvas>" }),
    );
    await page.goto(server.resolvedUrls.local[0] + "vehicle-review");
    return await page.evaluate(async (verify) => {
      const { preload, sprite } = await import("/art/stack.ts");
      await preload();
      const canvas = document.querySelector("canvas");
      canvas.width = 360;
      canvas.height = 70;
      const g = canvas.getContext("2d");
      return [3, 2, 5, 1, 4, 3].map((paint, id) => {
        g.clearRect(0, 0, 360, 70);
        const rear = new Set();
        for (const [i, angle] of [
          0,
          Math.PI / 4,
          -Math.PI / 4,
          -Math.PI / 4,
        ].entries()) {
          const parts = Array(12).fill(0);
          if (i) parts[0] = paint;
          if (i) {
            parts[2] = i - 1;
            rear.add(sprite(id, parts, -Math.PI / 4).toDataURL());
          }
          const image = sprite(id, parts, angle);
          g.drawImage(image, i * 90 - 13, -22);
        }
        if (verify && rear.size !== 3)
          throw Error("Indistinguishable spoilers on car " + id);
        return canvas.toDataURL();
      });
    }, path === ".");
  } finally {
    await page.close();
    await server.close();
  }
}

try {
  const before = await sample(process.argv[2]),
    after = await sample(".");
  const page = await browser.newPage({
    viewport: { width: 2328, height: 1340 },
  });
  const font = readFileSync("apps/client/public/fonts/fusion.woff2").toString(
    "base64",
  );
  await page.setContent(`
    <style>
      @font-face{font-family:fusion;src:url(data:font/woff2;base64,${font})}
      body{margin:0;background:#10172a;color:#ffedcc;font:24px/1.4 fusion;
        display:grid;grid-template-columns:152px 1080px 1080px;gap:2px 8px}
      div, header{display:grid;place-items:center;background:#202d44}
      header{height:66px;color:#ffb863;letter-spacing:2px}
      header:last-of-type{color:#75efcd}
      img{width:1080px;image-rendering:pixelated}
      div:nth-child(6n+4),div:nth-child(6n+5),div:nth-child(6n+6){background:#293851}
    </style>
    <header>OVERDRIVE</header><header>校准前　 /　 原厂　 ·　 换色　 ·　 小鸭尾　 ·　 高脚翼</header>
    <header>校准后　 /　 原厂　 ·　 换色　 ·　 小鸭尾　 ·　 高脚翼</header>
    ${["青梅 M3", "飞燕 S4", "潮汐 R7", "赤焰 V8", "流星 GT", "松风 86"]
      .map(
        (name, i) =>
          `<div>${name}</div><div><img src="${before[i]}"></div><div><img src="${after[i]}"></div>`,
      )
      .join("")}`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode()));
  });
  mkdirSync("test-results/comparison", { recursive: true });
  await page.screenshot({
    path: "test-results/comparison/vehicles.png",
    fullPage: true,
  });
} finally {
  await browser.close();
}
