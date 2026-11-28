// The broker's shared worker: one per browser profile while any Buzz tab is
// open. It holds the unlocked key and runs upstream's browser-host broker
// unchanged, answering the /api/relay/* requests the service worker forwards.
import "./shims/globals.ts";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { hexToBytes } from "nostr-tools/utils";
import { relayBrokerPlugin } from "../../browser-host/relay-broker.mjs";
import { serve, type BrokerRequest } from "./bridge.ts";
import { REPO_ROUTES, repoFiles } from "./repo-files.ts";
import { CHANNEL_ROUTES, channelAdmin } from "./channel-admin.ts";
import { AGENT_ROUTES, serverAgents } from "./server-agents.ts";
import { communityOf } from "./community.ts";
import { configureRelaySocket } from "./relay-socket.ts";
import { forgetRepositoryTokens } from "./replacements/project-git.ts";
import { forgetKey, sealKey, storedPubkey, unsealKey } from "./vault.ts";
import type { Attach, BrokerState, Call, Reply } from "./protocol.ts";

declare const self: SharedWorkerGlobalScope;

type Middleware = Parameters<typeof serve>[0];

let middleware: Middleware | undefined;
let viewer: string | undefined;
/** The key for the web client's own repository routes; the broker keeps its own copy. */
let ownKey: Uint8Array | undefined;
let failure: string | undefined;
let closers: (() => void)[] = [];

/** Recent warnings and errors: a shared worker's console is hard to reach. */
const recent: string[] = [];
const remember = (level: string, args: unknown[]) => {
  const line = `${new Date().toISOString()} ${level} ${args
    .map((arg) =>
      arg instanceof Error
        ? `${arg.message}\n${arg.stack ?? ""}`
        : typeof arg === "string"
          ? arg
          : JSON.stringify(arg),
    )
    .join(" ")}`;
  recent.push(line.slice(0, 2000));
  if (recent.length > 100) recent.shift();
};
for (const level of ["warn", "error"] as const) {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    remember(level, args);
    original(...args);
  };
}
self.addEventListener("unhandledrejection", (event) =>
  remember("unhandled", [event.reason]),
);
self.addEventListener("error", (event) =>
  remember("uncaught", [event.error ?? event.message]),
);

const relayUrl = `wss://${self.location.host}`;

async function start(secret: Uint8Array) {
  stop();
  const plugin = relayBrokerPlugin({
    identity: () => secret.slice(),
    relayUrl,
    // A browser installs no agents; they run on the server and are found
    // as relay members, like anyone else.
    agentLibrary: async () => ({ definitions: [], identities: [] }),
  }) as {
    configResolved(config: unknown): void;
    configureServer(server: unknown): Promise<void>;
  };
  plugin.configResolved({
    command: "serve",
    mode: "development",
    isProduction: false,
    server: { host: "127.0.0.1" },
  });
  let captured: Middleware | undefined;
  await plugin.configureServer({
    middlewares: { use: (fn: Middleware) => (captured = fn) },
    httpServer: {
      once: (event: string, fn: () => void) =>
        event === "close" && closers.push(fn),
    },
  });
  if (!captured) throw new Error("The broker registered no request handler");
  middleware = captured;
  viewer = getPublicKey(secret);
  ownKey = secret.slice();
  configureRelaySocket(() => {
    if (!ownKey) throw new Error("The Buzz key is locked");
    return ownKey.slice();
  });
  secret.fill(0);
}

function stop() {
  for (const close of closers) close();
  closers = [];
  middleware = undefined;
  viewer = undefined;
  ownKey?.fill(0);
  ownKey = undefined;
  forgetRepositoryTokens();
  configureRelaySocket(undefined);
}

function parseSecret(input: string): Uint8Array {
  const value = input.trim();
  if (/^[0-9a-f]{64}$/i.test(value)) return hexToBytes(value.toLowerCase());
  const decoded = nip19.decode(value);
  if (decoded.type !== "nsec")
    throw new Error(
      "Enter your private key: an nsec1… key or 64 hex characters.",
    );
  return decoded.data;
}

async function state(): Promise<BrokerState> {
  return { stored: await storedPubkey(), viewer, error: failure };
}

async function unlockWith(secret: Uint8Array) {
  failure = undefined;
  try {
    await start(secret);
  } catch (error) {
    failure = String((error as Error)?.message ?? error);
    throw error;
  }
}

const locked = (request: BrokerRequest) => ({
  status: 503,
  statusText: "Service Unavailable",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ] as [string, string][],
  body: new Blob([
    JSON.stringify({ error: "The Buzz key is locked", path: request.url }),
  ]).stream(),
});

const badCommunity = () => ({
  status: 400,
  statusText: "Bad Request",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ] as [string, string][],
  body: new Blob([JSON.stringify({ error: "Invalid community" })]).stream(),
});

async function handle(
  call: Call,
): Promise<{ value: unknown; transfer?: Transferable[] }> {
  switch (call.type) {
    case "state":
      return { value: await state() };
    case "create": {
      const secret = generateSecretKey();
      await sealKey(secret, getPublicKey(secret), call.passphrase);
      await unlockWith(secret);
      return { value: await state() };
    }
    case "import": {
      const secret = parseSecret(call.secret);
      await sealKey(secret, getPublicKey(secret), call.passphrase);
      await unlockWith(secret);
      return { value: await state() };
    }
    case "unlock":
      await unlockWith(await unsealKey(call.passphrase));
      return { value: await state() };
    case "lock":
      stop();
      return { value: await state() };
    case "forget":
      stop();
      await forgetKey();
      return { value: await state() };
    case "diagnostics":
      return { value: [...recent] };
    case "fetch": {
      const { url } = call.request;
      const ours =
        url.startsWith(REPO_ROUTES) ||
        url.startsWith(CHANNEL_ROUTES) ||
        url.startsWith(AGENT_ROUTES);
      let community: ReturnType<typeof communityOf> | undefined;
      try {
        community = ours
          ? communityOf(url, `https://${self.location.host}`)
          : undefined;
      } catch {
        community = undefined;
      }
      const response = !middleware
        ? locked(call.request)
        : ours && !community
          ? badCommunity()
          : community && ownKey && url.startsWith(REPO_ROUTES)
            ? await repoFiles({ community, key: ownKey }, call.request)
            : community && ownKey && url.startsWith(CHANNEL_ROUTES)
              ? await channelAdmin(community, call.request)
              : community && ownKey && url.startsWith(AGENT_ROUTES)
                ? await serverAgents(community, ownKey, call.request)
                : await serve(middleware, call.request);
      return {
        value: response,
        transfer: response.body ? [response.body] : [],
      };
    }
  }
}

function listen(port: MessagePort) {
  port.onmessage = async ({ data }: MessageEvent<Call | Attach>) => {
    if (data.type === "attach") {
      listen((data as Attach).port);
      return;
    }
    const call = data as Call;
    try {
      const { value, transfer } = await handle(call);
      port.postMessage(
        { id: call.id, ok: true, value } satisfies Reply,
        transfer ?? [],
      );
    } catch (error) {
      port.postMessage({
        id: call.id,
        ok: false,
        error: String((error as Error)?.message ?? error),
      } satisfies Reply);
    }
  };
  port.start();
}

self.onconnect = (event) => {
  const [port] = event.ports;
  if (port) listen(port);
};
