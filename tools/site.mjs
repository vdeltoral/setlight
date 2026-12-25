// Render the landing page images with the studio's own renderer.
// node tools/site.mjs [hero|stills|examples|readme|brand|preview|social|screens], or all at once.
import { chromium } from "playwright-core";
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const wanted = process.argv[2];
const out = "site/img";
mkdirSync(out + "/hero", { recursive: true });
mkdirSync("tests/.cache", { recursive: true });
const {
  outputFiles: [js],
} = await build({
  entryPoints: ["tools/site.js"],
  bundle: true,
  write: false,
  format: "iife",
  loader: { ".bin": "binary" },
  target: "es2022",
});
writeFileSync(
  "tests/.cache/site.html",
  '<canvas id="photo"></canvas><script>' + js.text.replaceAll("</script", "<\\/script") + "</script>",
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const save = (name, data) => writeFileSync(out + "/" + name, Buffer.from(data, "base64"));
async function renderer() {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(pathToFileURL(resolve("tests/.cache/site.html")).href);
  await page.waitForFunction(() => window.keys);
  return page;
}
// Capture the same lighting setup for first paint, devices without WebGL
// and the social preview. Render from source even before the first build.
async function landing(viewport, deviceScaleFactor) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor,
    reducedMotion: "reduce",
  });
  const { outputFiles } = await build({
    entryPoints: ["src/preview.js"],
    bundle: true,
    write: false,
    loader: { ".bin": "binary" },
  });
  await page.route("http://setlight.test/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/preview.js")
      return route.fulfill({ body: outputFiles[0].text, contentType: "text/javascript" });
    if (["/site.js", "/img/set.webp", "/img/portrait.webp"].includes(path)) return route.abort();
    return route.fulfill({ path: "site" + (path === "/" ? "/index.html" : path) });
  });
  await page.goto("http://setlight.test/");
  await page.waitForSelector('.live #portrait[aria-busy="false"]');
  return page;
}
const jobs = {
  async readme() {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
    });
    await page.goto(pathToFileURL(resolve("index.html")).href + "#preset=warm");
    await page.locator('[data-key="warm"][aria-pressed="true"]').waitFor();
    await page.locator('button[data-id="key"][aria-pressed="true"]').waitFor();
    await page.getByRole("spinbutton", { name: "Temperature", exact: true }).waitFor();
    // Frame both lights and the camera without covering the model with measurements.
    await page.mouse.move(120, 154);
    await page.mouse.wheel(0, -300);
    await page.mouse.down();
    await page.mouse.move(168, 154, { steps: 6 });
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await page.waitForFunction(
      () => document.querySelector("#progress").getAttribute("aria-valuenow") === "100",
    );
    await page.waitForTimeout(350);
    await page.screenshot({ path: "tests/.cache/readme.png" });
    execFileSync("cwebp", ["-quiet", "-q", "91", "tests/.cache/readme.png", "-o", "assets/studio.webp"]);
    await page.close();
  },
  async examples() {
    const page = await renderer();
    for (const room of ["loft", "home", "white", "black"])
      save("room-" + room + ".webp", await page.evaluate((k) => window.space(k), room));
    for (const subject of ["curls", "bob", "short"])
      for (const outfit of ["white", "black"]) {
        const key = subject + "-" + outfit;
        save("model-" + key + ".webp", await page.evaluate((k) => window.model(k), key));
      }
    await page.close();
  },
  async hero() {
    const page = await renderer();
    for (const tall of [false, true])
      for (let i = 0; i <= 20; i++)
        save(
          "hero/" + (tall ? "tall" : "wide") + "-" + String(i).padStart(2, "0") + ".webp",
          await page.evaluate(([a, t]) => window.hero(a, t), [i * 12 - 120, tall]),
        );
  },
  async stills() {
    const page = await renderer();
    for (const key of await page.evaluate(() => window.keys))
      save("preset-" + key + ".webp", await page.evaluate((k) => window.preset(k), key));
    for (const f of [1.2, 16])
      save("aperture-" + f + ".webp", await page.evaluate((v) => window.aperture(v), f));
    for (const n of [0, 1])
      save("exposure-" + n + ".webp", await page.evaluate((v) => window.exposure(v), n));
  },
  async brand() {
    const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
    const icon = readFileSync("site/icon.svg", "utf8");
    for (const [name, size] of [
      ["icon-180.png", 180],
      ["icon-512.png", 512],
    ]) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(
        "<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>" + icon,
      );
      await page.screenshot({ path: "site/" + name });
    }
  },
  async preview() {
    const page = await landing({ width: 1440, height: 960 }, 2);
    await page.addStyleTag({ content: ".preview{border-radius:0}.preview::after{display:none}" });
    await page.locator("#set").screenshot({ path: "tests/.cache/set.png" });
    execFileSync("cwebp", ["-quiet", "-q", "90", "tests/.cache/set.png", "-o", out + "/set.webp"]);
    save(
      "portrait.webp",
      await page
        .locator("#portrait canvas")
        .evaluate((canvas) => canvas.toDataURL("image/webp", 0.9).split(",")[1]),
    );
    await page.close();
  },
  async social() {
    const page = await landing({ width: 1200, height: 630 }, 1);
    await page.addStyleTag({
      content: `
        .top nav,.top button,.top .button,.intro p,.actions{display:none!important}
        .top .wrap{justify-content:center}
        .hero{padding-top:32px}
        .preview{margin-top:36px;max-width:1000px}
      `,
    });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "site/social.jpg", type: "jpeg", quality: 88 });
  },
  async screens() {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    await page.goto(pathToFileURL(resolve("index.html")).href);
    await page.waitForSelector("body.ready");
    const done = async () => {
      await page.waitForTimeout(80);
      await page.waitForFunction(
        () => document.querySelector("#progress").getAttribute("aria-valuenow") === "100",
      );
      await page.waitForTimeout(260);
    };
    const shoot = async (name, options = {}) => {
      const file = "tests/.cache/" + name + ".png";
      await page.screenshot({ path: file, ...options });
      execFileSync("cwebp", ["-quiet", "-q", "84", "-m", "6", file, "-o", out + "/" + name + ".webp"]);
    };
    await page.click("[data-key=window]");
    await done();
    await shoot("studio");
    await page.click("[data-key=soft]");
    for (const [key, value] of [
      ["Output", 100],
      ["Output", 60],
      ["Size", 60],
      ["Temperature", 3400],
    ]) {
      const field = page.getByRole("spinbutton", { name: key, exact: true });
      await field.fill(String(value));
      await field.press("Enter");
      await done();
      const n = await page.locator(".shot").count();
      await page.locator("#title").click();
      await page.keyboard.press("Escape");
      await page.keyboard.press("n");
      await page.waitForFunction((n) => document.querySelectorAll(".shot").length > n, n);
    }
    const box = await page.locator("#strip").boundingBox();
    await shoot("shots", { clip: { x: box.x, y: box.y, width: 700, height: box.height } });
    await page.locator("#strip").getByRole("button", { name: "Presets", exact: true }).click();
    await page.click("[data-key=rembrandt]");
    await done();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: /Setup sheet/ }).click();
    await (await download).saveAs("tests/.cache/sheet-site.png");
    execFileSync("cwebp", [
      ..."-quiet -q 82 -m 6 -resize 1440 0 tests/.cache/sheet-site.png -o".split(" "),
      out + "/sheet.webp",
    ]);
  },
};
const results = await Promise.allSettled(
  Object.entries(jobs)
    .filter(([name]) => !wanted || name === wanted)
    .map(([, job]) => job()),
);
await browser.close();
for (const { reason } of results) if (reason) console.error(reason);
process.exitCode = results.some((r) => r.reason) ? 1 : 0;
