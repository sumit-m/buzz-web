// Bundles the terminal's service into one file, so a host needs only Node.
//   node server/terminal/build.mjs [out dir]   (default server/terminal/dist)
import { fileURLToPath } from "node:url";
import { build } from "vite";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const out = process.argv[2] ?? at("./dist");
await build({
  configFile: false,
  root: at("../.."),
  logLevel: "warn",
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: at("./main.ts"),
    outDir: out,
    emptyOutDir: true,
    target: "node22",
    minify: false,
    rollupOptions: {
      output: { entryFileNames: "terminal.mjs", format: "es" },
    },
  },
});
console.log(`terminal built into ${out}`);
