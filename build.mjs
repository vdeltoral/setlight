import { build } from "esbuild";
import { readFileSync, writeFileSync, watch } from "node:fs";
import { createServer } from "node:http";

async function bundle() {
  const {
    outputFiles: [script],
  } = await build({
    entryPoints: ["src/main.js"],
    bundle: true,
    write: false,
    minify: true,
    format: "iife",
    target: ["es2022"],
    loader: { ".bin": "binary" },
    legalComments: "none",
  });
  const notice = readFileSync("node_modules/three/LICENSE", "utf8");
  const html = readFileSync("src/page.html", "utf8")
    .replace("/*css*/", () => readFileSync("src/style.css", "utf8"))
    .replace("/*js*/", () => "/*" + notice + "*/\n" + script.text.replaceAll("</script", "<\\/script"));
  writeFileSync("index.html", html);
}
await bundle();
if (process.argv.includes("--serve")) {
  let timer;
  watch("src", () => {
    clearTimeout(timer);
    timer = setTimeout(() => bundle().catch(console.error), 150);
  });
  createServer((req, res) => {
    if (!["/", "/index.html"].includes(req.url)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(readFileSync("index.html"));
  }).listen(5190, "127.0.0.1", () => console.log("Setlight · http://127.0.0.1:5190"));
}
