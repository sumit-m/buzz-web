/** What the agent panel plugin (plugins/composer) adds to the composer's
 * attachment strip, by the composer's conversation key: tiles for the
 * prompt's `@handles` after the files, as 0.X shows them, and Insert on
 * attached images. Read by a LOCAL DIVERGENCE in
 * src/features/messages/ComposerAttachments.tsx. */
import { type ReactNode, useCallback, useSyncExternalStore } from "react";

export type StripTile = Readonly<{ key: string; node: ReactNode }>;
export type ComposerStrip = Readonly<{
  tiles: readonly StripTile[];
  /** Puts an attached image's reference into the prompt; absent while the
   * agent's model takes no image references. */
  insert?: ((attachmentId: string) => void) | undefined;
}>;

export const stripKey = (channelId: string, threadRootId?: string) =>
  `${channelId}|${threadRootId ?? ""}`;

const strips = new Map<string, ComposerStrip>();
const listeners = new Map<string, Set<() => void>>();

export function setComposerStrip(key: string, strip: ComposerStrip | null) {
  if (strip) strips.set(key, strip);
  else if (!strips.delete(key)) return;
  for (const listener of listeners.get(key) ?? []) listener();
}

export function useComposerStrip(key: string | undefined) {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (key === undefined) return () => {};
      let set = listeners.get(key);
      if (!set) {
        set = new Set();
        listeners.set(key, set);
      }
      set.add(listener);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(key);
      };
    },
    [key],
  );
  const read = () => (key === undefined ? undefined : strips.get(key));
  return useSyncExternalStore(subscribe, read, read);
}
