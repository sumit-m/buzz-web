// The LOCAL DIVERGENCE that lets a channel clear empty open apps: a kind
// 9005 the relay signs is admitted and applied though it names messages the
// client never loaded.
import { expect, test } from "vitest";
import { eventVisibility } from "../../src/features/relay/event-access";
import { deletionApplies } from "../../src/features/relay/fold";

const relay = "a".repeat(64);
const author = "b".repeat(64);
const channel = "c";
const message = {
  id: "1".repeat(64),
  kind: 9,
  pubkey: author,
  created_at: 1,
  content: "hi",
  tags: [["h", channel]],
  sig: "",
};
const deletion = (
  pubkey: string,
  kind = 9005,
  targets = [message.id, "9".repeat(64)],
) => ({
  id: "2".repeat(64),
  kind,
  pubkey,
  created_at: 2,
  content: "",
  tags: [["h", channel], ...targets.map((id) => ["e", id])],
  sig: "",
});
const find = (id: string) => (id === message.id ? message : undefined);
const visible = (
  event: ReturnType<typeof deletion>,
  relaySelf?: string,
  access = true,
) => eventVisibility(() => access, find, relaySelf)(event);

test("the relay's clear deletion is visible though it names unloaded messages", () => {
  expect(visible(deletion(relay), relay)).toBe(true);
  expect(visible(deletion(relay), relay, false)).toBe(false);
  expect(visible(deletion(relay))).toBe(false);
  expect(visible(deletion(author), relay)).toBe(false);
  expect(visible(deletion(author, 9005, [message.id]), relay)).toBe(true);
});

test("and removes any author's message", () => {
  expect(deletionApplies(deletion(relay), message, relay)).toBe(true);
  expect(deletionApplies(deletion(relay), message, undefined)).toBe(false);
  expect(deletionApplies(deletion("d".repeat(64)), message, relay)).toBe(false);
  expect(deletionApplies(deletion(relay, 5), message, relay)).toBe(false);
  expect(deletionApplies(deletion(author), message, relay)).toBe(true);
});
