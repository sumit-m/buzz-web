// Stands in for src/bundled/readmes.ts where Settings imports it; see
// web/vite.config.ts. A plugin the web client runs with a module of its own
// (web/app/bundled.ts) shows that module's README, and ours that have a guide
// show theirs.
import { bundledReadmes as upstream } from "../../src/bundled/readmes";
import linkPreviews from "../../plugins/link-previews/README.md?raw";
import terminal from "../../plugins/terminal/README.md?raw";

export * from "../../src/bundled/readmes";

export const bundledReadmes: ReadonlyMap<string, string> = new Map([
  ...upstream,
  ["buzz.web-previews", linkPreviews],
  ["buzz-web.terminal", terminal],
]);
