/** One read of each agent's runtime for every view that shows it: the
 * profile's buttons, the Runtime tab and Delete's wording agree, and a failed
 * read is seen by all of them. */
import { useCallback, useSyncExternalStore } from "react";
import { type Runtime, runtime as readRuntime } from "./client";

export type RuntimeView = Readonly<{
  /** The last runtime read; kept when a later read fails. */
  runtime?: Runtime | undefined;
  error?: string | undefined;
}>;

type Entry = {
  relay: string;
  pubkey: string;
  view: RuntimeView;
  listeners: Set<() => void>;
  reading?: AbortController | undefined;
};

const NOTHING: RuntimeView = {};
const entries = new Map<string, Entry>();
const keyOf = (relay: string, pubkey: string) => `${relay} ${pubkey}`;

const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

function read(entry: Entry) {
  entry.reading?.abort();
  const controller = new AbortController();
  entry.reading = controller;
  const settle = (view: RuntimeView) => {
    if (entry.reading !== controller) return;
    entry.reading = undefined;
    entry.view = view;
    for (const listener of entry.listeners) listener();
  };
  readRuntime(entry.relay, entry.pubkey, controller.signal).then(
    (runtime) => settle({ runtime }),
    (error: unknown) => {
      if (!controller.signal.aborted)
        settle({ runtime: entry.view.runtime, error: message(error) });
    },
  );
}

/** Reads the agent's runtime again for every view of it. */
export function announce(pubkey: string) {
  for (const entry of entries.values())
    if (entry.pubkey === pubkey) read(entry);
}

function subscribe(relay: string, pubkey: string, listener: () => void) {
  const key = keyOf(relay, pubkey);
  let entry = entries.get(key);
  if (!entry) {
    entry = { relay, pubkey, view: NOTHING, listeners: new Set() };
    entries.set(key, entry);
    read(entry);
  }
  entry.listeners.add(listener);
  const held = entry;
  return () => {
    held.listeners.delete(listener);
    if (held.listeners.size) return;
    held.reading?.abort();
    entries.delete(key);
  };
}

export function useRuntime(agent: Readonly<{ relay: string; pubkey: string }>) {
  const { relay, pubkey } = agent;
  const view = useSyncExternalStore(
    useCallback(
      (listener: () => void) => subscribe(relay, pubkey, listener),
      [relay, pubkey],
    ),
    () => entries.get(keyOf(relay, pubkey))?.view ?? NOTHING,
  );
  return {
    ...view,
    reload: () => {
      const entry = entries.get(keyOf(relay, pubkey));
      if (entry) read(entry);
    },
  };
}
