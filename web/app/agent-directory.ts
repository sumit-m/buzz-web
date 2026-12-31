// LOCAL DIVERGENCE (buzz-web): the agents on the community's server as its
// members see them: who owns each and who it takes instructions from. The
// Server agents plugin supplies the read; the Agents page and the profile
// panel show it, and New message lets the viewer write to those they may use.
// Without that plugin there is no list. `scope` is the connection's, so
// another account, which may not see the same, has its own.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { splitPartition } from "../../src/features/relay/partition";

export type ListedAgent = Readonly<{
  pubkey: string;
  name: string;
  about: string;
  owner: string;
  respondTo: "owner-only" | "allowlist" | "anyone" | string;
  /** The people chosen besides the owner, for `allowlist`. */
  allowlist: readonly string[];
}>;

export type AgentDirectory = Readonly<{
  /** Missing until they were read once. */
  agents?: readonly ListedAgent[];
  error?: string;
}>;

type Read = (community: string) => Promise<readonly ListedAgent[]>;

const UNREAD: AgentDirectory = {};
/** Several places on a page show it: one read serves them. */
const RECENT_MS = 15_000;
let read: Read | undefined;
const kept = new Map<string, AgentDirectory>();
const latest = new Map<string, symbol>();
const asked = new Map<string, number>();
const listeners = new Set<() => void>();

const changed = () => {
  for (const listener of listeners) listener();
};

export function provideAgentDirectory(source: Read) {
  read = source;
  changed();
  return () => {
    if (read !== source) return;
    read = undefined;
    kept.clear();
    asked.clear();
    changed();
  };
}

async function refresh(scope: string) {
  const community = splitPartition(scope)?.communityOrigin;
  if (!read || !community) return;
  asked.set(scope, Date.now());
  const ask = Symbol();
  latest.set(scope, ask);
  let next: AgentDirectory;
  try {
    next = { agents: await read(community) };
  } catch (reason) {
    const before = kept.get(scope)?.agents;
    next = {
      ...(before && { agents: before }),
      error: reason instanceof Error ? reason.message : String(reason),
    };
  }
  if (latest.get(scope) !== ask) return;
  kept.set(scope, next);
  changed();
}

/** After an owner changed one of the agents. */
export function rereadAgentDirectory() {
  for (const scope of asked.keys()) void refresh(scope);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The community's list, asked again when `version` changes; undefined where
 * there is none. */
export function useAgentDirectory(
  scope: string | undefined,
  version?: string,
): AgentDirectory | undefined {
  const available = useSyncExternalStore(subscribe, () => !!read);
  const directory = useSyncExternalStore(subscribe, () =>
    scope ? kept.get(scope) : undefined,
  );
  useEffect(() => {
    if (!available || !scope) return;
    const recent = Date.now() - (asked.get(scope) ?? 0) < RECENT_MS;
    if (version !== undefined || !recent) void refresh(scope);
  }, [available, scope, version]);
  return available && scope ? (directory ?? UNREAD) : undefined;
}

/** The server's agents the viewer may write to, their own included. */
export function useUsableAgents(
  scope: string | undefined,
): ReadonlySet<string> {
  const agents = useAgentDirectory(scope)?.agents;
  return useMemo(() => {
    const viewer = scope && splitPartition(scope)?.viewer;
    return new Set(
      agents
        ?.filter((agent) => mayUse(agent, viewer))
        .map((agent) => agent.pubkey),
    );
  }, [agents, scope]);
}

export const mayUse = (agent: ListedAgent, viewer: string | undefined) =>
  !!viewer &&
  (agent.owner === viewer ||
    agent.respondTo === "anyone" ||
    (agent.respondTo === "allowlist" && agent.allowlist.includes(viewer)));

/** Other people's agents, those the viewer may use first. */
export function othersAgents(
  directory: AgentDirectory | undefined,
  own: readonly { pubkey: string }[],
  viewer: string | undefined,
) {
  const mine = new Set(own.map((agent) => agent.pubkey));
  return (directory?.agents ?? [])
    .filter((agent) => !mine.has(agent.pubkey))
    .sort(
      (a, b) =>
        Number(mayUse(b, viewer)) - Number(mayUse(a, viewer)) ||
        a.name.localeCompare(b.name),
    );
}
