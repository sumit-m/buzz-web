// The web client's own bundled plugins, added after upstream's by
// web/app/bundled.ts.
import type { BundledPlugin } from "../src/plugins/manager";
import * as composer from "./composer";
import composerManifest from "./composer/manifest.json";
import * as media from "./media";
import mediaManifest from "./media/manifest.json";

export const webPlugins: readonly BundledPlugin[] = [
  {
    manifest: { ...composerManifest, apiVersion: 1 },
    module: composer,
    enabledByDefault: true,
  },
  {
    manifest: { ...mediaManifest, apiVersion: 1 },
    module: media,
    enabledByDefault: true,
  },
];
