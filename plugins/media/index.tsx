/** Generated images and videos in messages, boxed beside their info sidebar
 * (prompt, settings, sources; Copy Prompt, Edit, Regenerate). The browser
 * counterpart of 0.X's image sidecar view. */
import type { PluginModule } from "../../src/plugins/api";
import { followCommunities } from "../../web/app/community";
import { GeneratedMessage } from "./GeneratedMessage";
import { mediaPairs } from "../shared/generated/sidecar";

export const inject = ["conversation", "relay", "communityReader"];
export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  const { conversation, relay } = ctx;
  ctx.conversation.registerMessage({
    id: "generated-media",
    title: "Generated media",
    matches: (message) => mediaPairs(message.attachments).length > 0,
    ownsAttachment: (message, attachment) =>
      mediaPairs(message.attachments).some(
        (pair) =>
          pair.media.url === attachment.url ||
          pair.sidecar.url === attachment.url,
      ),
    component: (props) => (
      <GeneratedMessage {...props} conversation={conversation} relay={relay} />
    ),
  });
};
