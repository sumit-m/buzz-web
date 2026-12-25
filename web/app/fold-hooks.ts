// Stands in for src/features/relay/plugin-request.ts where the relay fold
// (src/features/relay/fold.ts) imports it; see web/vite.config.ts. Upstream's
// rows carry no tags, so the fold, which reads each message event once, also
// hands its link preview snapshots to plugins/link-previews, and what it calls
// the files it links to to plugins/viewer.
import { pluginRequestId as upstream } from "../../src/features/relay/plugin-request";
import type { EventData } from "../../src/features/relay/events";
import { noteSnapshots } from "../../plugins/link-previews/snapshots";
import { noteLinkNames } from "../../plugins/viewer/link-names";

export * from "../../src/features/relay/plugin-request";

export function pluginRequestId(event: EventData) {
  noteSnapshots(event);
  noteLinkNames(event.content);
  return upstream(event);
}
