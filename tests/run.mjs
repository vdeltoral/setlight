import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("tests/.cache", { recursive: true });
const result = await build({
  entryPoints: ["tests/geometry.js"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  write: false,
  loader: { ".bin": "binary" },
});
writeFileSync("tests/.cache/geometry.mjs", result.outputFiles[0].contents);
await import("./.cache/geometry.mjs");
