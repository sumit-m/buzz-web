// Builds the web client into web/dist: the app with the broker worker, then
// the service worker as a classic script at /sw.js.
import { fileURLToPath } from "node:url";
import { build } from "vite";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const root = at("..");
const out = process.env.BUZZ_WEB_OUT
  ? fileURLToPath(new URL(process.env.BUZZ_WEB_OUT, `file://${process.cwd()}/`))
  : at("./dist");
process.env.BUZZ_WEB_OUT = out;

process.chdir(root);
await build({ configFile: at("./vite.config.ts"), root, mode: "production" });
await build({
  configFile: false,
  root,
  logLevel: "warn",
  build: {
    outDir: out,
    emptyOutDir: false,
    target: "es2022",
    minify: true,
    lib: {
      entry: at("./broker/sw.ts"),
      formats: ["iife"],
      name: "buzzServiceWorker",
      fileName: () => "sw.js",
    },
  },
});
console.log(`web client built into ${out}`);
