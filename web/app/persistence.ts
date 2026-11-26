// Stands in for src/features/relay/persistence.ts where the relay service
// creates its channel cache (web/vite.config.ts, APP_HOOKS). Upstream keeps
// each channel's recent messages, the channel list and profiles in IndexedDB
// for a day, on the user's disk. Here they live in the tab's memory only: a
// browser restart reads them from the relay again, and nothing of a
// conversation stays on disk.
import type {
  HeadPersistence,
  SavedHead,
  SavedStartup,
} from "../../src/features/relay/persistence";

export * from "../../src/features/relay/persistence";

/** As upstream keeps at most this many channels. */
const MAX_HEADS = 64;

type Partition = {
  heads: Map<string, SavedHead>;
  startup: SavedStartup | undefined;
  profiles: unknown[];
};

const partitions = new Map<string, Partition>();

export function createHeadPersistence(
  viewer: string,
  relay: string,
): HeadPersistence {
  const scope = `${viewer}:${relay}`;
  const partition = (): Partition => {
    let found = partitions.get(scope);
    if (!found) {
      found = { heads: new Map(), startup: undefined, profiles: [] };
      partitions.set(scope, found);
    }
    return found;
  };
  return {
    read: async () => [...partition().heads.values()],
    readStartup: async () => partition().startup,
    async writeStartup(patch) {
      const current = partition();
      current.startup = { ...current.startup, ...patch };
    },
    readProfiles: async () => [...partition().profiles],
    async writeProfiles(events, optional = []) {
      partition().profiles = [...events, ...optional];
    },
    async write(head) {
      const { heads } = partition();
      heads.delete(head.channelId);
      heads.set(head.channelId, head);
      for (const [channelId] of heads) {
        if (heads.size <= MAX_HEADS) break;
        heads.delete(channelId);
      }
    },
    async remove(channelId) {
      partition().heads.delete(channelId);
    },
    async retain(channelIds) {
      const keep = new Set(channelIds);
      const { heads } = partition();
      for (const channelId of [...heads.keys()])
        if (!keep.has(channelId)) heads.delete(channelId);
    },
    async clear() {
      partitions.delete(scope);
    },
    usage: async () =>
      new TextEncoder().encode(JSON.stringify([...partition().heads.values()]))
        .length,
    close() {},
  };
}
