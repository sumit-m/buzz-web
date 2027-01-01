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

/** Off until someone turns them on. A group gives its people nothing yet: no
 * channels, and no mentions on our relay. */
const OFF_AT_FIRST = new Set(["buzz.groups"]);

/** Upstream plugins a browser runs with a module of our own, by id. */
const IN_BROWSER = new Map([["buzz.web-previews", linkPreviews]]);

export const bundledPlugins = [
  ...upstream
    .filter(({ manifest }) => !DESKTOP_ONLY.has(manifest.id))
    .map((entry) => {
      const { id } = entry.manifest;
      const module = IN_BROWSER.get(id) ?? entry.module;
      return OFF_AT_FIRST.has(id)
        ? { ...entry, module, enabledByDefault: false }
        : { ...entry, module };
    }),
  ...webPlugins,
];
