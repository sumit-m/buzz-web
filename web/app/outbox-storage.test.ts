// A sent message stays on disk only until the relay confirms it.
import { expect, it } from "vitest";
import type {
  OutboxStorage,
  OutgoingEvent,
} from "../../src/features/relay/outbox";
import { pendingOnly } from "./outbox-storage";

const item = (id: string, delivery: OutgoingEvent["delivery"]) =>
  ({
    event: { id, kind: 9, content: id, tags: [], created_at: 1, pubkey: "a" },
    delivery,
  }) as unknown as OutgoingEvent;

it("keeps unsent messages and drops confirmed ones, on save and on load", async () => {
  let saved: readonly OutgoingEvent[] = [];
  const disk: OutboxStorage = {
    load: () => [item("old", "seen"), item("waiting", "failed")],
    save: (operations) => {
      saved = operations;
    },
  };
  const storage = pendingOnly(disk);

  const loaded = await storage.load();
  expect(loaded.map((i) => i.event.id)).toEqual(["waiting"]);

  await storage.save([
    item("sent", "seen"),
    item("ok", "accepted"),
    item("sending", "sending"),
    item("unknown", "unknown"),
  ]);
  expect(saved.map((i) => i.event.id)).toEqual(["sending", "unknown"]);
});
