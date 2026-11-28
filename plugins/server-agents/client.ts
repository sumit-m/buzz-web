/**
 * buzz-agents' API on the community's server, through the web worker
 * (`web/broker/server-agents.ts`), which signs each request as the owner.
 */
import { relayOrigin } from "../../src/features/communities/destination";
import type { NipOaAuthorization } from "../../src/features/host/service";

const ROUTES = "/api/web/server-agents/agents";

export type ServerAgent = Readonly<{
  pubkey: string;
  name: string;
  harness: string;
  model?: string;
  about?: string | null;
  /** The owner's attestation is on the server. */
  attested: boolean;
}>;

/** How systemd sees the agent's unit (buzz-agents' `AgentStatus`). */
export type UnitStatus = Readonly<{
  /** The agent's name in agents.toml: its unit is `buzz-agent@<name>`. */
  name: string;
  state: "running" | "starting" | "waiting" | "stopping" | "failed" | "stopped";
  pid?: number | null;
  /** Unix seconds it has run since. */
  since?: number | null;
  restarts: number;
  last_exit?: string | null;
  memory: Readonly<{
    current?: number | null;
    peak?: number | null;
    max?: number | null;
  }>;
}>;

export type Runtime = Readonly<
  {
    status: UnitStatus;
    /** Deleted in the web app and kept off until added again. */
    removed: boolean;
    harness: string;
    command: string;
    acp: string;
    model?: string | null;
    permissionMode?: string | null;
    memoryMax?: string | null;
  } & Settings & {
      /** The owner's effort, or agents.toml's; null for the harness's default. */
      effort: string | null;
      /** The levels the harness offers for its model, as it last reported. */
      effortLevels: readonly EffortLevel[];
    }
>;

/** What the owner sets in the profile, laid over agents.toml on the server
 * (buzz-agents `settings.rs`). */
export type Settings = Readonly<{
  respondTo: "owner-only" | "allowlist" | "anyone" | string;
  allowlist: readonly string[];
  sessionPolicy: "channel" | "thread" | string;
  parallel: number;
}>;

export type EffortLevel = Readonly<{
  value: string;
  name?: string;
  description?: string;
}>;

export type LogLine = Readonly<{ at: number; priority: number; text: string }>;

/** A route for `community` (its wss:// or https:// URL). */
function route(
  community: string,
  path = "",
  params: Record<string, string> = {},
) {
  const origin = relayOrigin(community);
  const query = new URLSearchParams(params);
  if (origin !== location.origin) query.set("community", origin);
  const search = query.toString();
  return `${ROUTES}${path}${search ? `?${search}` : ""}`;
}

async function call<T>(
  url: string,
  signal: AbortSignal,
  body?: unknown,
): Promise<T | undefined> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    signal,
    ...(body === undefined
      ? {}
      : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) {
    const reason = await response
      .json()
      .then((value: { error?: unknown }) => value.error)
      .catch(() => undefined);
    throw new Error(
      typeof reason === "string" && reason
        ? reason
        : `The server answered ${response.status}`,
    );
  }
  return response.status === 204 ? undefined : ((await response.json()) as T);
}

export async function listServerAgents(community: string, signal: AbortSignal) {
  return (await call<ServerAgent[]>(route(community), signal)) ?? [];
}

export const activate = (
  community: string,
  pubkey: string,
  auth: NipOaAuthorization,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/activate`), signal, { auth });

export const checkProfile = (
  community: string,
  pubkey: string,
  profile: Readonly<{ name: string; picture?: string }>,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/profile`), signal, profile);

export const remove = (
  community: string,
  pubkey: string,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/remove`), signal, {});

export async function runtime(
  community: string,
  pubkey: string,
  signal: AbortSignal,
) {
  const found = await call<Runtime>(
    route(community, `/${pubkey}/runtime`),
    signal,
  );
  if (!found) throw new Error("The server sent no runtime");
  return found;
}

/** Starts, stops or restarts the agent's unit on the server. */
export const control = (
  community: string,
  pubkey: string,
  verb: "start" | "stop" | "restart",
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/${verb}`), signal, {});

export const readLog = async (
  community: string,
  pubkey: string,
  lines: number,
  signal: AbortSignal,
) =>
  (
    await call<{ lines: LogLine[] }>(
      route(community, `/${pubkey}/log`, { lines: String(lines) }),
      signal,
    )
  )?.lines ?? [];

/** The owner's instructions for the agent, as the server keeps them. */
export async function readInstructions(
  community: string,
  pubkey: string,
  signal: AbortSignal,
) {
  const found = await call<{ instructions: string }>(
    route(community, `/${pubkey}/instructions`),
    signal,
  );
  return found?.instructions ?? "";
}

/** Replaces them; the server restarts the agent, if it runs, to carry them. */
export const writeInstructions = (
  community: string,
  pubkey: string,
  instructions: string,
  signal: AbortSignal,
) =>
  call<void>(route(community, `/${pubkey}/instructions`), signal, {
    instructions,
  });

/** Keeps the owner's settings; the server restarts the agent, if it runs.
 * An empty `effort` is the harness's default. */
export const writeSettings = (
  community: string,
  pubkey: string,
  settings: Settings & { effort: string },
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/settings`), signal, settings);

/** Asks the agent to cancel its turn in the channel, over the relay. */
export const cancelTurn = (
  community: string,
  pubkey: string,
  channelId: string,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/cancel`), signal, { channelId });
