import { afterEach, expect, it, vi } from "vitest";
import type { Loader } from "../../src/bundled/link-previews/loader";
import type { OutgoingMessage } from "../../src/features/messages/outgoing-message";
import { HOLD_MS, holdForCards, prepare } from "./prepare";

const ORIGIN = "https://buzz.example.org";
const message = (text: string) =>
  ({
    channelId: "c",
    text,
    recipients: [],
    references: [],
    attachments: [],
    picks: {},
  }) as unknown as OutgoingMessage;
/** A loader whose page read never finishes. */
const stuck = {
  page: () => ({ value: new Promise(() => {}), release() {} }),
} as unknown as Loader;

afterEach(() => vi.useRealTimers());

it("sends a message whose card is still being read once the wait runs out, and keeps later ones behind it", async () => {
  vi.useFakeTimers();
  const sent: string[] = [];
  const publish = async (held: OutgoingMessage) => {
    sent.push(held.text);
  };
  const start = (url: string) => prepare(url, stuck, undefined);
  expect(
    holdForCards(
      message("see https://example.org/slow"),
      ORIGIN,
      start,
      publish,
    ),
  ).toBe(true);
  expect(holdForCards(message("and then this"), ORIGIN, start, publish)).toBe(
    true,
  );
  await vi.advanceTimersByTimeAsync(HOLD_MS - 1);
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent).toEqual(["see https://example.org/slow", "and then this"]);
  expect(
    holdForCards(message("nothing to wait for"), ORIGIN, start, publish),
  ).toBe(false);
});

it("never holds a message for a link that gets no card", () => {
  const publish = vi.fn(async () => {});
  expect(
    holdForCards(
      message("https://github.com/example-org/example"),
      ORIGIN,
      (url) => prepare(url, stuck, undefined),
      publish,
    ),
  ).toBe(false);
});
