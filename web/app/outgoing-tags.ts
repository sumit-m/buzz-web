/** Tags a plugin adds to the next chat message the app builds, the way
 * `signMessageTokens` adds chips. The composer plugin uses it for its hidden
 * `buzz-composer` tag. Upstream has no such extension point, so
 * `message-tokens.ts` here hands these to the message builder. */
import type { OutgoingMessage } from "../../src/features/messages/outgoing-message";

type Tags = readonly (readonly string[])[];

let pending: Tags = [];
let offered: Tags = [];

/** Tags for the messages a plugin recognises as its own, whichever send gate
 * ends up publishing them. Only one gate keeps a message, so a gate's own
 * tags can't be the only way in. */
export type OutgoingTagSource = Readonly<{
  /** None when the message isn't this source's. */
  tags(message: OutgoingMessage): Tags;
  /** The event a message a gate kept went out as. A message the host
   * publishes itself reports its id to its composer instead. */
  published?(message: OutgoingMessage, id: string): void;
}>;

const sources = new Set<OutgoingTagSource>();

export function addOutgoingTagSource(source: OutgoingTagSource) {
  sources.add(source);
  return () => void sources.delete(source);
}

function sourced(message: OutgoingMessage): Tags {
  return [...sources].flatMap((source) => {
    try {
      return source.tags(message);
    } catch (error) {
      console.warn("Outgoing tag source failed", error);
      return [];
    }
  });
}

/** The first message `send` or `reply` that `publish` makes synchronously
 * carries `tags`. */
export function withOutgoingTags<T>(tags: Tags, publish: () => T): T {
  const previous = pending;
  pending = tags;
  try {
    return publish();
  } finally {
    pending = previous;
  }
}

/** From a send gate that keeps nothing: the sources' tags for `message`,
 * taken if the host publishes it in this same tick and dropped otherwise (a
 * later gate kept or refused it). */
export function offerSourcedTags(message: OutgoingMessage) {
  const tags = sourced(message);
  if (!tags.length) return;
  offered = tags;
  queueMicrotask(() => {
    if (offered === tags) offered = [];
  });
}

/** Publishes a message a send gate kept, with the gate's `tags` and the
 * sources'. */
export function publishHeld(
  tags: Tags,
  message: OutgoingMessage,
  publish: () => Promise<string>,
) {
  const sent = withOutgoingTags([...tags, ...sourced(message)], publish);
  sent.then(
    (id) => {
      for (const source of sources) source.published?.(message, id);
    },
    () => {},
  );
  return sent;
}

/** The tags `withOutgoingTags` is publishing or a gate offered, if any. The
 * first caller takes them. */
export function takeOutgoingTags(): string[][] {
  const tags = [...pending, ...offered];
  pending = [];
  offered = [];
  return tags.map((tag) => [...tag]);
}
