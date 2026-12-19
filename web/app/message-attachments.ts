// Stands in for src/features/relay/attachments.ts where the message builder
// (src/features/relay/messages.ts) imports it; see web/vite.config.ts. A new
// message or reply also carries the link preview snapshots its sender's
// client made ready (plugins/link-previews).
import { attachmentMessage as upstream } from "../../src/features/relay/attachments";
import { snapshotTags } from "../../plugins/link-previews/snapshots";
import { communityOrigin } from "./community";

export * from "../../src/features/relay/attachments";

export function attachmentMessage(...args: Parameters<typeof upstream>) {
  const message = upstream(...args);
  const [content, , origin] = args;
  return {
    ...message,
    tags: [
      ...message.tags,
      ...snapshotTags(content, origin ?? communityOrigin()),
    ],
  };
}
