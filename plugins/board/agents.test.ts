// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://board.example/" }
import { afterEach, expect, it, vi } from "vitest";
import type { RelayData } from "../../src/features/relay/service";
import { agentsState, followAgents, resume } from "./agents";
import type { Board, Task } from "./model";
import { boardState, followIdentity, refresh } from "./store";

const START = 1_800_000_000_000;
const AGENT = "a".repeat(64);

/** A relay whose agent is there and types only when told to. */
function relayOf(channelType: string) {
  const heard = new Set<() => void>();
  let typing: { channelId: string; pubkey: string }[] = [];
  let presence = "online";
  const send = vi.fn();
  const reply = vi.fn();
  const listen = (listener: () => void) => {
    heard.add(listener);
    return () => void heard.delete(listener);
  };
  const session = {
    typing: { snapshot: () => typing, subscribe: listen },
    presence: {
      status: () => presence,
      subscribe: (_key: string, listener: () => void) => listen(listener),
    },
    profiles: {
      snapshot: () => new Map([[AGENT, { name: "Opus" }]]),
      subscribe: listen,
      ensure: async () => {},
    },
    channels: { list: () => ({ channels: [{ id: "c", channelType }] }) },
    messages: { send, reply },
  };
  const relay = {
    snapshot: () => ({ status: "ready", session }),
    subscribe: () => () => {},
  } as unknown as RelayData;
  const tell = () => {
    for (const listener of [...heard]) listener();
  };
  return {
    relay,
    send,
    reply,
    types: (on: boolean) => {
      typing = on ? [{ channelId: "c", pubkey: AGENT }] : [];
      tell();
    },
    appears: (status: string) => {
      presence = status;
      tell();
    },
  };
}

async function hold(session: Task["agent_session"], helper?: string) {
  const task = { id: "t", agent: "opus", agent_session: session } as Task;
  const work = {
    agent: AGENT,
    message: "m",
    channel: "c",
    finished: false,
    at: START - 60_000,
    seen: false,
    ...(helper ? { helper } : {}),
  };
  const board = { version: "1", tasks: [task], work: { t: work } };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(board)));
  followIdentity("someone");
  await refresh();
  return { task, work };
}

const stopped = () => agentsState.snapshot().stopped;
let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  followIdentity(undefined);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("calls a held task interrupted once its agent was silent for a while", async () => {
  vi.useFakeTimers({ now: START });
  const { task, work } = await hold("working");
  const { relay, reply, types } = relayOf("stream");
  stop = followAgents(relay);
  await vi.advanceTimersByTimeAsync(14_000);
  expect(stopped()).toEqual({});
  types(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(stopped()).toEqual({});
  await vi.advanceTimersByTimeAsync(9_000);
  types(false);
  await vi.advanceTimersByTimeAsync(14_000);
  expect(stopped()).toEqual({});
  await vi.advanceTimersByTimeAsync(2_000);
  expect(stopped()).toEqual({ t: "interrupted" });

  const board: Board = boardState.snapshot().board;
  expect(board.tasks).toHaveLength(1);
  resume(task, work, "WEB-4");
  expect(reply).toHaveBeenCalledWith(
    "c",
    "m",
    expect.stringMatching(/^@Opus .*WEB-4/),
    [AGENT],
  );
  await vi.advanceTimersByTimeAsync(20_000);
  expect(stopped()).toEqual({});
  await vi.advanceTimersByTimeAsync(15_000);
  expect(stopped()).toEqual({ t: "interrupted" });
});

it("leaves an agent that waits alone, unless it is offline", async () => {
  vi.useFakeTimers({ now: START });
  await hold("working", "sonnet");
  const { appears, relay } = relayOf("stream");
  appears("unknown");
  stop = followAgents(relay);
  await vi.advanceTimersByTimeAsync(60_000);
  appears("online");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(stopped()).toEqual({});
  appears("offline");
  expect(stopped()).toEqual({ t: "offline" });
  // The page went behind another window, which stops presence.
  appears("unknown");
  expect(stopped()).toEqual({ t: "offline" });
  appears("online");
  expect(stopped()).toEqual({});
});
