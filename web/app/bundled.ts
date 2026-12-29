// Stands in for upstream's bundled plugin list where the app's services
// (src/app/services.ts) import it; see web/vite.config.ts. Upstream's plugins
// come first and unchanged, except those a browser can't use, then ours from
// plugins/.
import { bundledPlugins as upstream } from "../../src/bundled/index";
import { webPlugins } from "../../plugins";
import * as linkPreviews from "../../plugins/link-previews";
import "./media-downloads";
import "./theme.css";
import "./tint-palette";

/** Community Marketplace finds plugins to install, and a browser can't
 * load an external plugin (its Add to Buzz would go nowhere). Moderation's
 * relay admin calls exist only in the desktop app. Terminal opens a shell on
 * the person's own computer; ours (plugins/terminal) runs `buzz` alone. */
const DESKTOP_ONLY = new Set([
  "buzz.community-marketplace",
  "buzz.relay-staff",
  "buzz.terminal",
]);

/** Upstream plugins a browser runs with a module of our own, by id. */
const IN_BROWSER = new Map([["buzz.web-previews", linkPreviews]]);

export const bundledPlugins = [
  ...upstream
    .filter(({ manifest }) => !DESKTOP_ONLY.has(manifest.id))
    .map((entry) => {
      const module = IN_BROWSER.get(entry.manifest.id);
      return module ? { ...entry, module } : entry;
    }),
  ...webPlugins,
];
