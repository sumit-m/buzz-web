// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Runtime } from "./client";
import { announce, useRuntime } from "./runtime-store";

const read = vi.hoisted(() => vi.fn());
vi.mock("./client", () => ({ runtime: read }));

const running = { status: { state: "running" } } as unknown as Runtime;
const stopped = { status: { state: "stopped" } } as unknown as Runtime;
const agent = { relay: "https://relay.example.org", pubkey: "a".repeat(64) };

test("every view of an agent shows one runtime, and a failed read keeps it", async () => {
  read.mockResolvedValueOnce(running);
  const hero = renderHook(() => useRuntime(agent));
  const tab = renderHook(() => useRuntime(agent));
  await waitFor(() => expect(hero.result.current.runtime).toBe(running));
  expect(tab.result.current.runtime).toBe(running);
  expect(read).toHaveBeenCalledTimes(1);

  read.mockResolvedValueOnce(stopped);
  act(() => announce(agent.pubkey));
  await waitFor(() => expect(hero.result.current.runtime).toBe(stopped));
  expect(tab.result.current.runtime).toBe(stopped);

  read.mockRejectedValueOnce(new Error("The server did not answer"));
  act(() => tab.result.current.reload());
  await waitFor(() =>
    expect(hero.result.current.error).toBe("The server did not answer"),
  );
  expect(hero.result.current.runtime).toBe(stopped);
  expect(tab.result.current.error).toBe("The server did not answer");
});
