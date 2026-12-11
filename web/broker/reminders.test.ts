// Reminders are the desktop's kind 30300 records: self-encrypted content,
// exactly a `d` and a `not_before` or `expiration` tag, the tag matching the
// status. The web worker must read and write the same records.
import { finalizeEvent, generateSecretKey, getPublicKey } from "nostr-tools";
import * as nip44 from "nostr-tools/nip44";
import { describe, expect, it, vi } from "vitest";

const published: unknown[] = [];
vi.mock("./relay-socket.ts", () => ({
  publishEvent: vi.fn(async (_relay: string, event: { id: string }) => {
    published.push(event);
    return event.id;
  }),
}));

const {
  admitReminder,
  decodeReminders,
  reminderRoute,
  reminders,
  signReminder,
} = await import("./reminders");

const key = generateSecretKey();
const now = 1_800_000_000;
const d = "0123456789abcdef0123456789abcdef";
const target = {
  eventId: "a".repeat(64),
  channelId: "c1",
  preview: "hi",
  authorPubkey: "b".repeat(64),
};
const pending = (extra = {}) => ({
  d,
  createdAt: now,
  notBefore: now + 3600,
  content: { target, status: "pending" },
  ...extra,
});

describe("signReminder", () => {
  it("writes the desktop's record: self-encrypted content, d and not_before", () => {
    const event = signReminder(key, pending(), now);
    expect(event.kind).toBe(30300);
    expect(event.pubkey).toBe(getPublicKey(key));
    expect(event.tags).toEqual([
      ["d", d],
      ["not_before", String(now + 3600)],
    ]);
    const self = nip44.getConversationKey(key, getPublicKey(key));
    expect(JSON.parse(nip44.decrypt(event.content, self))).toEqual({
      target,
      status: "pending",
    });
    expect(decodeReminders(key, [event])).toEqual([
      { eventId: event.id, content: { target, status: "pending" } },
    ]);
  });

  it("closes a reminder with an expiration a month or more away", () => {
    const event = signReminder(
      key,
      {
        d,
        createdAt: now,
        expiration: now + 30 * 86_400,
        content: { target, status: "done" },
      },
      now,
    );
    expect(event.tags[1]).toEqual(["expiration", String(now + 30 * 86_400)]);
    expect(admitReminder(key, event)).toBe(true);
  });

  it("keeps a saved item's label id", () => {
    const content = { target, status: "pending", label: "reply" };
    const event = signReminder(key, pending({ content }), now);
    expect(decodeReminders(key, [event])).toEqual([
      { eventId: event.id, content },
    ]);
  });

  it("refuses intent the desktop refuses", () => {
    for (const intent of [
      pending({ d: "short" }),
      pending({ createdAt: now - 120 }),
      pending({ expiration: now + 30 * 86_400 }),
      pending({ content: { target, status: "done" } }),
      pending({ content: { status: "pending" } }),
      pending({ extra: 1 }),
      pending({ content: { target, status: "pending", label: "Reply" } }),
    ])
      expect(() => signReminder(key, intent, now)).toThrow("Invalid reminder");
  });
});

it("decodes only the viewer's own valid reminders", () => {
  const mine = signReminder(key, pending(), now);
  const other = signReminder(generateSecretKey(), pending(), now);
  const forged = { ...mine, content: `${mine.content}x` };
  expect(
    decodeReminders(key, [other, forged, mine]).map((r) => r.eventId),
  ).toEqual([mine.id]);
});

it("publishes only a reminder whose tag matches its status, and leaves other kinds to the host", async () => {
  const route = reminderRoute(
    "POST",
    "/api/relay/publish",
    "https://community.example",
  );
  if (!route) throw new Error("no route");
  const post = (event: unknown) =>
    reminders(key, route, {
      method: "POST",
      url: "/api/relay/publish",
      headers: {},
      body: new Response(JSON.stringify(event)).body,
    });
  const at = Math.floor(Date.now() / 1000);
  const good = signReminder(
    key,
    pending({ createdAt: at, notBefore: at + 3600 }),
    at,
  );
  const sent = await post(good);
  expect(sent.response?.status).toBe(200);
  expect(published).toEqual([good]);

  const self = nip44.getConversationKey(key, getPublicKey(key));
  const mismatched = finalizeEvent(
    {
      kind: 30300,
      created_at: good.created_at,
      content: nip44.encrypt(JSON.stringify({ target, status: "done" }), self),
      tags: good.tags,
    },
    key,
  );
  expect((await post(mismatched)).response?.status).toBe(400);

  const message = finalizeEvent(
    { kind: 9, created_at: 1, content: "hi", tags: [] },
    key,
  );
  const passed = await post(message);
  expect(passed.response).toBeUndefined();
  expect(JSON.parse(new TextDecoder().decode(passed.body)).id).toBe(message.id);
  expect(published).toHaveLength(1);
});
