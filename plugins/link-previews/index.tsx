// Stands in for upstream's Link previews plugin (buzz.web-previews) in the web
// client; see web/app/bundled.ts. Upstream reads every linked page on each
// reader's computer, which a browser can't. Here the sender's client reads it
// once through the folder server while the link is in the composer, and the
// message carries the card as a snapshot tag (snapshots.ts).
import type { PluginModule } from "../../src/plugins/api";
import { createLoader } from "../../src/bundled/link-previews/loader";
import { DraftCard, SentCard } from "./Card";
import { LARGE_ASPECT } from "./LargeCard";
import { previewHost } from "./host";
import { claimsLink } from "./links";
import { holdForCards, prepare } from "./prepare";
import { communityOrigin } from "../../web/app/community";
import { publishHeld } from "../../web/app/outgoing-tags";
import { forgetReady, hasPicture } from "./snapshots";

export const inject = ["conversation", "relay"];
export const apply: PluginModule["apply"] = (ctx) => {
  const loader = createLoader(previewHost);
  ctx.effect(() => () => {
    loader.stop();
    forgetReady();
  });
  const { relay } = ctx;
  // A message whose link cards are still being readied waits for them, a
  // moment at most, so sending straight after pasting keeps the card.
  ctx.conversation.registerSendGate({
    id: "cards",
    hold: (message, session) =>
      holdForCards(
        message,
        communityOrigin(),
        (url) => prepare(url, loader, session.attachments?.uploadForNewChat),
        (held) =>
          publishHeld([], held, () => ctx.conversation.publish(session, held)),
      ),
  });
  ctx.conversation.registerLinkPreview({
    id: "web",
    title: "Web page preview",
    matches: claimsLink,
    order: 100,
    drafts: true,
    // Large where the card has a picture: every such link in a message.
    sizes: (url) => ({
      small: true,
      large: { aspect: LARGE_ASPECT },
      prefer: hasPicture(url) ? "large" : "small",
    }),
    component: (props) =>
      props.messageId ? (
        <SentCard {...props} messageId={props.messageId} relay={relay} />
      ) : (
        <DraftCard {...props} loader={loader} relay={relay} />
      ),
  });
};
