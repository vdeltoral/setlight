import { chromium } from "playwright-core";
import { build } from "esbuild";
import { writeFileSync, mkdirSync } from "node:fs";
const {
  outputFiles: [js],
} = await build({
  entryPoints: ["tools/thumbnails.js"],
  bundle: true,
  write: false,
  format: "iife",
  loader: { ".bin": "binary" },
  target: "es2022",
});
mkdirSync("tests/.cache", { recursive: true });
writeFileSync(
  "tests/.cache/preview.html",
  '<canvas id="photo"></canvas><script>' + js.text.replaceAll("</script", "<\\/script") + "</script>",
);
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await b.newPage();
  p.on("console", (m) => console.log(m.text().slice(0, 700)));
  p.on("pageerror", (e) => console.error(e.stack?.slice(0, 450)));
  await p.goto(new URL("../tests/.cache/preview.html", import.meta.url).href);
  await p.waitForFunction(() => window.keys);
  const keys = await p.evaluate(() => window.keys);

  const previews = {};
  for (const key of keys) previews[key] = await p.evaluate((k) => window.make(k), key);
  writeFileSync("assets/previews.json", JSON.stringify(previews, null, 2) + "\n");
} finally {
  await b.close();
}
