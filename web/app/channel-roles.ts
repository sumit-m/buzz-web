// LOCAL DIVERGENCE (buzz-web): in a channel only its owners and admins add
// people and change roles; others bring their own agents. Our relay enforces
// it and picks the starting role (buzz-db `channel_admission.rs`). Solo chats,
// direct messages, groups and huddle rooms keep Buzz's rules.
import type { ChannelSummary } from "../../src/features/relay/contracts";

type Channel = Pick<
  ChannelSummary,
  "channelType" | "huddle" | "readOnly" | "viewerRole"
>;

/** Whether the viewer may add others here, not just their own agents. A role
 * not read yet doesn't take the choice away; the relay has the last word. */
export const addsPeople = (channel: Channel | undefined) =>
  !!channel &&
  (!!channel.huddle ||
    !["stream", "forum"].includes(channel.channelType ?? "") ||
    (!channel.readOnly &&
      !["member", "bot"].includes(channel.viewerRole ?? "")));
