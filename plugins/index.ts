// The web client's own bundled plugins, added after upstream's by
// web/app/bundled.ts.
import type { BundledPlugin } from "../src/plugins/manager";
import * as agentColours from "./agent-colours";
import agentColoursManifest from "./agent-colours/manifest.json";
import * as channelAdmin from "./channel-admin";
import channelAdminManifest from "./channel-admin/manifest.json";
import channelTasksManifest from "./channel-tasks/manifest.json";
import * as channelTasks from "./channel-tasks/plugin.js";
import * as composer from "./composer";
import * as dashboard from "./dashboard";
import dashboardManifest from "./dashboard/manifest.json";
import composerManifest from "./composer/manifest.json";
import * as files from "./files";
import * as keyBackup from "./key-backup";
import keyBackupManifest from "./key-backup/manifest.json";
import filesManifest from "./files/manifest.json";
import * as media from "./media";
import mediaManifest from "./media/manifest.json";
import * as serverAgents from "./server-agents";
import serverAgentsManifest from "./server-agents/manifest.json";
import * as terminal from "./terminal";
import terminalManifest from "./terminal/manifest.json";
import * as viewer from "./viewer";
import viewerManifest from "./viewer/manifest.json";

export const webPlugins: readonly BundledPlugin[] = [
  {
    manifest: { ...channelTasksManifest, apiVersion: 1 },
    module: channelTasks,
    enabledByDefault: true,
  },
  {
    manifest: { ...agentColoursManifest, apiVersion: 1 },
    module: agentColours,
    enabledByDefault: true,
  },
  {
    manifest: { ...keyBackupManifest, apiVersion: 1 },
    module: keyBackup,
    enabledByDefault: true,
  },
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
    manifest: { ...dashboardManifest, apiVersion: 1 },
    module: dashboard,
    enabledByDefault: true,
  },
  {
    manifest: { ...serverAgentsManifest, apiVersion: 1 },
    module: serverAgents,
    enabledByDefault: true,
  },
  {
    manifest: { ...terminalManifest, apiVersion: 1 },
    module: terminal,
    enabledByDefault: true,
  },
];
