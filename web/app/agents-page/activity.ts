/** What the viewer's agents do now, and when each agent last wrote. */
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { createStore } from "../../../plugins/shared/store";
import { retryRead } from "../../../src/features/relay/read-retry";
import type { RelaySession } from "../../../src/features/relay/session";

type Written = Readonly<{ pubkey: string; kind: number; created_at: number }>;

/** What the session reads by author in every channel the viewer is in. */
const MESSAGES = [9, 40002, 40008];
/** How many questions one read takes. */
const FILTERS = 4;
const AGAIN_MS = 30_000;
const noSubscribe = () => () => {};

const placeOf = (session: RelaySession, channelId: string | null) => {
  const channel = session.channels
    .list()
    .channels.find(({ id }) => id === channelId);
  if (!channel) return "Working";
  if (channel.channelType === "dm") return "Working in a direct message";
  return `Working in ${channel.channelType === "solo" ? "" : "#"}${channel.name}`;
};

/** Each agent working now, with a line that says where; agents tell only
 * their owner. */
export function useWorking(
  session: RelaySession | undefined,
): ReadonlyMap<string, string> {
  const activity = session?.agentActivity;
  const now = useSyncExternalStore(activity?.subscribe ?? noSubscribe, () =>
    JSON.stringify(
      activity
        ?.snapshot()
        .turns.filter(({ state }) => state === "working")
        .sort((a, b) => a.timestamp - b.timestamp)
        .map(({ agent, channelId }) => [agent, channelId]) ?? [],
    ),
  );
  return useMemo(
    () =>
      new Map(
        session
          ? (JSON.parse(now) as [string, string | null][]).map(
              ([agent, channelId]) => [agent, placeOf(session, channelId)],
            )
          : [],
      ),
    [session, now],
  );
}

/** By community, then agent; kept while the page is open. */
const written = createStore<ReadonlyMap<string, number>>(new Map());

/** When each of `agents` last wrote where the viewer can read it, in Unix
 * seconds. `reads` counts the times they were all asked about. */
export function useLastActive(
  session: RelaySession | undefined,
  agents: readonly string[],
) {
  const times = written.use();
  const [reads, setReads] = useState(0);
  const keys = [...agents].sort().join();
  const scope = session?.scope ?? "";
  useEffect(() => {
    if (!session || !keys) return;
    const wanted = keys.split(",");
    const stopped = new AbortController();
    const note = (events: readonly Written[]) => {
      const next = new Map(written.snapshot());
      for (const { pubkey, created_at } of events) {
        const key = `${scope} ${pubkey}`;
        next.set(key, Math.max(next.get(key) ?? 0, created_at));
      }
      if (events.length) written.set(next);
    };
    const groups = Array.from(
      { length: Math.ceil(wanted.length / FILTERS) },
      (_, index) => wanted.slice(index * FILTERS, (index + 1) * FILTERS),
    );
    const ask = (group: readonly string[]) =>
      retryRead(
        (signal) =>
          session.read(
            group.map((agent) => ({
              kinds: MESSAGES,
              authors: [agent],
              limit: 1,
            })),
            { signal, fresh: true },
          ),
        stopped.signal,
        // The session cancels what is asked while it still connects.
        () => true,
      );
    const read = async (group: readonly string[]) => {
      while (!stopped.signal.aborted)
        try {
          return note(await ask(group));
        } catch {
          await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
        }
    };
    void Promise.all(groups.map(read)).then(() => {
      if (!stopped.signal.aborted) setReads((count) => count + 1);
    });
    const stop = session.subscribeLive(({ events }) =>
      note(
        events.filter(
          ({ kind, pubkey }) =>
            MESSAGES.includes(kind) && wanted.includes(pubkey),
        ),
      ),
    );
    return () => {
      stopped.abort();
      stop();
    };
  }, [session, scope, keys]);
  return {
    reads,
    lastActive: useCallback(
      (agent: string) => times.get(`${scope} ${agent}`),
      [times, scope],
    ),
  };
}
