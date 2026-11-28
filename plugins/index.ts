// The web client's own bundled plugins, added after upstream's by
// web/app/bundled.ts.
import type { BundledPlugin } from "../src/plugins/manager";
import * as channelAdmin from "./channel-admin";
import channelAdminManifest from "./channel-admin/manifest.json";
import * as composer from "./composer";
import composerManifest from "./composer/manifest.json";
import * as files from "./files";
import filesManifest from "./files/manifest.json";
import * as media from "./media";
import mediaManifest from "./media/manifest.json";
import * as serverAgents from "./server-agents";
import serverAgentsManifest from "./server-agents/manifest.json";
import * as viewer from "./viewer";
import viewerManifest from "./viewer/manifest.json";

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
  {
    manifest: { ...filesManifest, apiVersion: 1 },
    module: files,
    enabledByDefault: true,
  },
  {
    manifest: { ...viewerManifest, apiVersion: 1 },
    module: viewer,
    enabledByDefault: true,
  },
  {
    manifest: { ...channelAdminManifest, apiVersion: 1 },
    module: channelAdmin,
    enabledByDefault: true,
  },
  {
    manifest: { ...serverAgentsManifest, apiVersion: 1 },
    module: serverAgents,
    enabledByDefault: true,
  },
];
