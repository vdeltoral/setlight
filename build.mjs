import { build } from "esbuild";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  watch,
} from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

// index.html is one self-contained file that runs from disk.
// dist/ is the website: a landing page at / and the studio at /studio/.
const common = {
  entryPoints: ["src/boot.js"],
  bundle: true,
  minify: true,
  write: false,
  target: ["es2022", "chrome111", "safari16.4", "firefox113"],
  legalComments: "none",
};
const notice = () => "/*" + readFileSync("node_modules/three/LICENSE", "utf8") + "*/\n";
const page = () =>
  readFileSync("src/page.html", "utf8").replace("/*css*/", () => readFileSync("src/style.css", "utf8"));

async function offline() {
  const {
    outputFiles: [script],
  } = await build({ ...common, format: "iife", loader: { ".bin": "binary" } });
  writeFileSync(
    "index.html",
    page()
      .replace("<!--head-->", "")
      .replace("/*js*/", () => notice() + script.text.replaceAll("</script", "<\\/script")),
  );
}
const hash = (data) => createHash("sha256").update(data).digest("hex").slice(0, 10);
async function site() {
  rmSync("dist", { recursive: true, force: true });
  mkdirSync("dist/studio", { recursive: true });
  cpSync("site", "dist", { recursive: true });
  const { outputFiles, metafile } = await build({
    ...common,
    format: "esm",
    splitting: true,
    metafile: true,
    outdir: "dist/assets",
    publicPath: "/assets/",
    entryNames: "[name]-[hash]",
    chunkNames: "[name]-[hash]",
    assetNames: "[name]-[hash]",
    banner: { js: "/* Three.js, MIT license: /licenses.txt */" },
    loader: { ".bin": "file" },
  });
  mkdirSync("dist/assets", { recursive: true });
  for (const { path, contents } of outputFiles) writeFileSync(path, contents);
  writeFileSync("dist/licenses.txt", "three.js\n\n" + readFileSync("node_modules/three/LICENSE", "utf8"));
  const names = Object.keys(metafile.outputs).map((f) => "/" + f.replace(/^dist\//, ""));
  const boot = names.find((n) => n.includes("/boot-")),
    figure = names.find((n) => n.endsWith(".bin")),
    scripts = names.filter((n) => n.endsWith(".js") && n !== boot);
  const head = [
    ...scripts.map((n) => `<link rel="modulepreload" href="${n}" />`),
    `<link rel="preload" href="${figure}" as="fetch" crossorigin />`,
    '<link rel="icon" href="/icon.svg" type="image/svg+xml" />',
    '<link rel="apple-touch-icon" href="/icon-180.png" />',
    '<link rel="manifest" href="/studio/manifest.webmanifest" />',
    '<meta name="description" content="Place lights, move the camera and see the portrait." />',
  ].join("\n    ");
  const studio = page()
    .replace("<!--head-->", head)
    .replace('<div class="brand">', '<a class="brand" href="/" aria-label="Setlight home">')
    .replace("<span>Setlight</span>\n      </div>", "<span>Setlight</span>\n      </a>")
    .replace(/<script>\s*\/\*js\*\/\s*<\/script>/, `<script type="module" src="${boot}"></script>`);
  if (!studio.includes('type="module"') || !studio.includes("</a>"))
    throw new Error("The studio page did not build");
  writeFileSync("dist/studio/index.html", studio);
  // The worker caches exactly this build, and a new build replaces it.
  const files = ["/studio/", "/icon.svg", ...names];
  writeFileSync(
    "dist/studio/sw.js",
    readFileSync("src/worker.js", "utf8")
      .replace("/*version*/", hash(studio + files.join()))
      .replace("/*files*/", files.map((f) => JSON.stringify(f)).join(", ")),
  );
}
const args = process.argv.slice(2);
const run = () => Promise.all([args.includes("--site") || offline(), args.includes("--offline") || site()]);
await run();

if (args.includes("--serve")) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".woff2": "font/woff2",
    ".mp4": "video/mp4",
    ".txt": "text/plain",
    ".webmanifest": "application/manifest+json",
  };
  let timer;
  for (const folder of ["src", "site"])
    watch(folder, { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => run().catch(console.error), 150);
    });
  const files = () => new Set(readdirSync("dist", { recursive: true }).map((f) => "/" + f));
  createServer((req, res) => {
    let path = new URL(req.url, "http://localhost").pathname;
    if (path.endsWith("/")) path += "index.html";
    if (!files().has(path) || statSync(join("dist", path)).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": types[extname(path)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(readFileSync(join("dist", path)));
  }).listen(5190, "127.0.0.1", () => console.log("Setlight · http://127.0.0.1:5190"));
}
