// Stands in for upstream's bundled plugin list where the app's services
// (src/app/services.ts) import it; see web/vite.config.ts. Upstream's plugins
// come first and unchanged, except those a browser can't use, then ours from
// plugins/.
import { bundledPlugins as upstream } from "../../src/bundled/index";
import { webPlugins } from "../../plugins";
import "./theme.css";

/** Community Marketplace finds plugins to install, and a browser can't
 * load an external plugin (its Add to Buzz would go nowhere). Moderation's
 * relay admin calls exist only in the desktop app. */
const DESKTOP_ONLY = new Set([
  "buzz.community-marketplace",
  "buzz.relay-staff",
]);

export const bundledPlugins = [
  ...upstream.filter(({ manifest }) => !DESKTOP_ONLY.has(manifest.id)),
  ...webPlugins,
];
