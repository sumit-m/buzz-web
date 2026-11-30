// Stands in for src/features/relay/outbox-storage.ts where the outbox takes its
// journal (web/vite.config.ts, APP_HOOKS). Upstream keeps your sent messages on
// disk after the relay confirms them, up to 2048, and shows them again after a
// reload. Here only what isn't delivered yet is kept, so nothing of a
// conversation stays on disk (as web/app/persistence.ts), and a message the
// relay no longer has (a cleared channel) doesn't come back. Copies an earlier
// version saved are dropped at the first save after loading.
import {
  browserOutboxStorage as upstream,
  purgeOutboxStorage,
} from "../../src/features/relay/outbox-storage";
import type {
  OutboxStorage,
  OutgoingEvent,
} from "../../src/features/relay/outbox";

export { purgeOutboxStorage };

/** Confirmed by the relay, with nothing left to recover. */
export const delivered = (item: OutgoingEvent) =>
  (item.delivery === "seen" || item.delivery === "accepted") && !item.recovery;

const undelivered = (items: readonly OutgoingEvent[]) =>
  items.filter((item) => !delivered(item));

export function browserOutboxStorage(scope: string): OutboxStorage {
  return pendingOnly(upstream(scope));
}

export function pendingOnly(storage: OutboxStorage): OutboxStorage {
  return {
    ...storage,
    async load(options) {
      return undelivered(await storage.load(options));
    },
    save(operations, options) {
      return storage.save(undelivered(operations), options);
    },
  };
}
