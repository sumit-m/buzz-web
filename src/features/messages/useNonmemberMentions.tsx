// LOCAL DIVERGENCE (buzz-web): no dialog. Mentioning someone outside the
// channel invites them at once, as 0.X does. When that can't happen, the send
// fails with a reason the composer shows under the draft, which stays unsent.
import type { ComposerSession } from "./composer-session";
import { canAddMembers } from "../channel-members/members";
import type { MentionRecipient } from "./mention-draft";

/** Invites mentioned people before a captured send. The session owns durable additions. */
export function useNonmemberMentions(
  session: ComposerSession,
  channelId: string,
  _restoreFocus: () => void,
) {
  const channel = session.channels
    .list()
    .channels.find((item) => item.id === channelId);
  const canAdd = !!channel && canAddMembers(session, channel);
  return {
    async prepare(
      people: readonly MentionRecipient[],
      signal: AbortSignal,
      current: () => boolean,
    ): Promise<readonly string[] | null> {
      const check = () => {
        signal.throwIfAborted();
        if (!current()) throw new Error("The draft changed. Send it again.");
      };
      check();
      if (!canAdd) throw new Error(notInChannel(people));
      // Requested together, so they go to the relay together.
      const results = await Promise.allSettled(
        people.map((person) =>
          session.memberAdditions.add(channelId, person.pubkey),
        ),
      );
      signal.throwIfAborted();
      const refusals = people.flatMap((person, index) => {
        const result = results[index];
        return result?.status === "rejected"
          ? [refused(person, result.reason)]
          : [];
      });
      if (refusals.length) throw new Error(refusals.join(" "));
      check();
      return [];
    },
    dialog: null,
  };
}

function notInChannel(people: readonly MentionRecipient[]) {
  const names = people.map((person) => person.name).join(", ");
  return `${names} ${people.length === 1 ? "is" : "are"} not in this channel.`;
}

function refused({ name }: MentionRecipient, reason: unknown) {
  const message = reason instanceof Error ? reason.message : String(reason);
  if (/policy:owner_only/i.test(message))
    return `Unable to invite ${name}, only the agent owner can add this agent to channel.`;
  if (/policy:nobody/i.test(message))
    return `Unable to invite ${name}, ${name} doesn't accept channel invites.`;
  return `Unable to invite ${name}: ${message}`;
}
