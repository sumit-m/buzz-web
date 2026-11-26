/** Tags a plugin adds to the next chat message the app builds, the way
 * `signMessageTokens` adds chips. The composer plugin uses it for its hidden
 * `buzz-composer` tag. Upstream has no such extension point, so
 * `message-tokens.ts` here hands these to the message builder. */
let pending: readonly (readonly string[])[] = [];

/** The first message `send` or `reply` that `publish` makes synchronously
 * carries `tags`. */
export function withOutgoingTags<T>(
  tags: readonly (readonly string[])[],
  publish: () => T,
): T {
  const previous = pending;
  pending = tags;
  try {
    return publish();
  } finally {
    pending = previous;
  }
}

/** The tags `withOutgoingTags` is publishing, if any. The first caller takes them. */
export function takeOutgoingTags(): string[][] {
  const tags = pending;
  pending = [];
  return tags.map((tag) => [...tag]);
}
