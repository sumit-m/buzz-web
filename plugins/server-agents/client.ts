/**
 * buzz-agents' API on the community's server, through the web worker
 * (`web/broker/server-agents.ts`), which signs each request as the owner.
 */
import { relayOrigin } from "../../src/features/communities/destination";
import type { NipOaAuthorization } from "../../src/features/host/service";

const ROUTES = "/api/web/server-agents/agents";
const HARNESS_ROUTES = "/api/web/server-agents/harnesses";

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
    /** Disabled in the web app: kept off until enabled. */
    disabled: boolean;
    /** buzz-agents' harness id (`claude`, `grok`, …). */
    harness: string;
    /** It runs on a preset harness, which can be asked what it offers. */
    preset: boolean;
    command: string;
    acp: string;
    model?: string | null;
    permissionMode?: string | null;
    memoryMax?: string | null;
    displayName?: string | null;
    about?: string | null;
    /** Another community's agent has its key: Delete leaves it the key,
     * user and home. */
    sharedKey: boolean;
  } & Settings & {
      /** The owner's effort, or agents.toml's; null for the harness's default. */
      effort: string | null;
    }
>;

/** A harness the server can run agents on, and whether it can now. */
export type Harness = Readonly<{
  id: string;
  title: string;
  state: "ready" | "needs-sign-in" | "not-installed";
  /** It offers models to pick (mage and imagine don't). */
  models: boolean;
}>;

export type Choice = Readonly<{
  value: string;
  name: string;
  description?: string;
}>;

/** What a harness offers now, asked live (never kept). */
export type Offer = Readonly<{
  models: readonly Choice[];
  /** The model it starts on. */
  current?: string | null;
  modes: readonly Choice[];
  /** For the model asked about. */
  efforts: readonly Choice[];
  preferredMode?: string | null;
  preferredEffort?: string | null;
}>;

/** What a new agent is made with. */
export type Creation = Readonly<{
  name: string;
  harness: string;
  model?: string;
  mode?: string;
  effort?: string;
}>;

/** What the owner changes on the Runtime tab; an empty value clears it. */
export type Edit = Readonly<{
  model?: string;
  mode?: string;
  displayName?: string;
  about?: string;
  memoryMax?: string;
}>;

/** What the owner sets in the profile, laid over agents.toml on the server
 * (buzz-agents `settings.rs`). */
export type Settings = Readonly<{
  respondTo: "owner-only" | "allowlist" | "anyone" | string;
  allowlist: readonly string[];
  sessionPolicy: "channel" | "thread" | string;
  parallel: number;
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

/** Deletes it from the server; `copyLeft` when its key stays for its agent
 * in another community. */
export const deleteAgent = async (
  community: string,
  pubkey: string,
  signal: AbortSignal,
) =>
  (await call<{ copyLeft: boolean }>(
    route(community, `/${pubkey}/delete`),
    signal,
    {},
  )) ?? { copyLeft: false };

/** Disable keeps it off on the server until Enable. */
export const setEnabled = (
  community: string,
  pubkey: string,
  enabled: boolean,
  signal: AbortSignal,
) =>
  call<void>(
    route(community, `/${pubkey}/${enabled ? "enable" : "disable"}`),
    signal,
    {},
  );

export const editAgent = (
  community: string,
  pubkey: string,
  edit: Edit,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/edit`), signal, edit);

/** A new agent in `community`; the app then activates it with the owner's
 * attestation, which starts it. */
export async function createAgent(
  community: string,
  creation: Creation,
  signal: AbortSignal,
) {
  const made = await call<{ name: string; pubkey: string }>(
    route(community),
    signal,
    creation,
  );
  if (!made) throw new Error("The server made no agent");
  return made;
}

function harnessRoute(
  community: string,
  path = "",
  params: Record<string, string> = {},
) {
  const origin = relayOrigin(community);
  const query = new URLSearchParams(params);
  if (origin !== location.origin) query.set("community", origin);
  const search = query.toString();
  return `${HARNESS_ROUTES}${path}${search ? `?${search}` : ""}`;
}

export async function listHarnesses(community: string, signal: AbortSignal) {
  return (await call<Harness[]>(harnessRoute(community), signal)) ?? [];
}

/** Asks the harness, on the server, what it offers now: its models and
 * modes, and with `model` that model's effort levels. Takes seconds. */
export async function offer(
  community: string,
  harness: string,
  model: string | undefined,
  signal: AbortSignal,
) {
  const found = await call<Offer>(
    harnessRoute(community, `/${harness}/offer`, model ? { model } : {}),
    signal,
  );
  if (!found) throw new Error("The harness answered nothing");
  return found;
}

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
