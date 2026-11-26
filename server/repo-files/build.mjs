// Bundles the repository server into one file, upstream's snapshot reader
// and nostr-tools included, so a host needs only Node and git to run it.
//   node server/repo-files/build.mjs [out dir]   (default server/repo-files/dist)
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
      output: { entryFileNames: "repo-files.mjs", format: "es" },
    },
  },
});
console.log(`repo-files built into ${out}`);
