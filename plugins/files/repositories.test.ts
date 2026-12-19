import { expect, it, vi } from "vitest";
import type { RelaySession } from "../../src/features/relay/session";
import { loadRepository } from "./repositories";

const cancelled = () => new DOMException("Relay read cancelled", "AbortError");
const route = { type: "repo", owner: "a".repeat(64), dtag: "notes" } as const;
const sessionWith = (load: ReturnType<typeof vi.fn>) =>
  ({ repositories: { load } }) as unknown as RelaySession;

it("reads again when the session retires a read, and fails on anything else", async () => {
  vi.useFakeTimers();
  const detail = { channels: [] };
  const retired = vi
    .fn()
    .mockRejectedValueOnce(cancelled())
    .mockRejectedValueOnce(cancelled())
    .mockResolvedValue(detail);
  const read = loadRepository(
    sessionWith(retired),
    route,
    new AbortController().signal,
  );
  await vi.runAllTimersAsync();
  await expect(read).resolves.toBe(detail);

  const missing = vi.fn().mockRejectedValue(new Error("not-found"));
  await expect(
    loadRepository(sessionWith(missing), route, new AbortController().signal),
  ).rejects.toThrow("not-found");
  expect(missing).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});
