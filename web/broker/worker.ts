// The broker's shared worker: one per browser profile while any Buzz tab is
// open. It holds the unlocked key and runs upstream's browser-host broker
// unchanged, answering the /api/relay/* requests the service worker forwards.
import "./shims/globals.ts";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { hexToBytes } from "nostr-tools/utils";
import { relayBrokerPlugin } from "../../browser-host/relay-broker.mjs";
import { serve, type BrokerRequest, type BrokerResponse } from "./bridge.ts";
import {
  FOLDER_ROUTES,
  folderFiles,
  forgetFolderTokens,
} from "./folder-files.ts";
import { REPO_ROUTES, repoFiles } from "./repo-files.ts";
import { reminderRoute, reminders } from "./reminders.ts";
import { CHANNEL_ROUTES, channelAdmin } from "./channel-admin.ts";
import { AGENT_ROUTES, serverAgents } from "./server-agents.ts";
import { ADMIN_ROUTES, serverAdmin } from "./server-admin.ts";
import { TERMINAL_ROUTES, terminal } from "./terminal.ts";
import { type Community, communityOf } from "./community.ts";
import { MEDIA_ROUTES, mediaFiles } from "./media-files.ts";
import { configureRelaySocket } from "./relay-socket.ts";
import { forgetRepositoryTokens } from "./replacements/project-git.ts";
import { sealKey, storedPubkey, unsealKey } from "./vault.ts";
import {
  type Attach,
  type BrokerState,
  type Call,
  LOCKED_ERROR,
  type Reply,
} from "./protocol.ts";

declare const self: SharedWorkerGlobalScope;

type Middleware = Parameters<typeof serve>[0];

/** The web client's own routes, by prefix, tried in this order; any other
 * request is upstream's relay route. */
const OWN_ROUTES: readonly (readonly [
  string,
  (
    community: Community,
    key: Uint8Array,
    request: BrokerRequest,
  ) => Promise<BrokerResponse>,
])[] = [
  [
    REPO_ROUTES,
    (community, key, request) => repoFiles({ community, key }, request),
  ],
  [
    FOLDER_ROUTES,
    (community, key, request) => folderFiles({ community, key }, request),
  ],
  [
    CHANNEL_ROUTES,
    (community, _key, request) => channelAdmin(community, request),
  ],
  [
    MEDIA_ROUTES,
    (community, key, request) => mediaFiles({ community, key }, request),
  ],
  [AGENT_ROUTES, serverAgents],
  [ADMIN_ROUTES, serverAdmin],
  [
    TERMINAL_ROUTES,
    (community, key, request) => terminal({ community, key }, request),
  ],
];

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
    if (!ownKey) throw new Error(LOCKED_ERROR);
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
  forgetFolderTokens();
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

/** One of the broker's own relay routes, for the sign-in screens: the relay's
 * JSON, or an Error carrying its `error` and `status`. */
async function relayCall(route: string, payload: unknown) {
  if (!middleware) throw new Error(LOCKED_ERROR);
  const response = await serve(middleware, {
    method: "POST",
    url: `/api/relay/${route}`,
    headers: { "content-type": "application/json" },
    body: new Blob([JSON.stringify(payload)]).stream(),
  });
  const text = response.body ? await new Response(response.body).text() : "";
  let result: Record<string, unknown> = {};
  try {
    result = JSON.parse(text);
  } catch {}
  if (response.status >= 400)
    throw Object.assign(
      new Error(
        typeof result.error === "string"
          ? result.error
          : `The relay returned an error (${response.status})`,
      ),
      { status: response.status },
    );
  return result;
}

/** Claims the invite as the running key; codes the page maps to copy. */
async function claim(code: string) {
  const result = await relayCall("claim", { code });
  if (result.status !== "joined" && result.status !== "already_member")
    throw new Error("Unable to confirm that you joined. Try again.");
}

/** The relay refuses a non-member's reads; anything else (a slow network) is
 * not proof, so only a refusal counts as no. */
async function refusedAsNonMember() {
  try {
    await relayCall("query", [{ kinds: [0], authors: [viewer], limit: 1 }]);
    return false;
  } catch (error) {
    return (error as { status?: number }).status === 403;
  }
}

async function publishName(name: string) {
  try {
    await relayCall("profile", { name, picture: "", existing: {} });
  } catch (error) {
    console.warn("The profile could not be published", error);
  }
}

async function state(): Promise<BrokerState> {
  return { stored: await storedPubkey(), viewer, error: failure };
}

async function unlockWith(secret: Uint8Array) {
  // Another tab unlocking with the key already in use: the passphrase was
  // right, and restarting would cut every open tab's watchers off.
  if (middleware && getPublicKey(secret) === viewer) {
    secret.fill(0);
    return;
  }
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
    JSON.stringify({ error: LOCKED_ERROR, path: request.url }),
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
    case "import": {
      // Signing in without an invite: only a key the community knows.
      const secret = parseSecret(call.secret);
      await unlockWith(secret.slice());
      if (await refusedAsNonMember()) {
        stop();
        secret.fill(0);
        throw new Error("not_member");
      }
      await sealKey(secret, getPublicKey(secret), call.passphrase);
      secret.fill(0);
      return { value: await state() };
    }
    case "join": {
      // The key is stored only once the relay admits it, so a refused code
      // leaves no key in this browser and no member on the relay.
      const secret = call.secret
        ? parseSecret(call.secret)
        : generateSecretKey();
      await unlockWith(secret.slice());
      try {
        await claim(call.code);
      } catch (error) {
        stop();
        secret.fill(0);
        throw error;
      }
      await sealKey(secret, getPublicKey(secret), call.passphrase);
      secret.fill(0);
      await publishName(call.name);
      return { value: await state() };
    }
    case "reveal": {
      const secret = await unsealKey(call.passphrase);
      const nsec = nip19.nsecEncode(secret);
      secret.fill(0);
      return { value: nsec };
    }
    case "verify": {
      // The dashboard's password check: nothing changes, the key stays here.
      const secret = await unsealKey(call.passphrase).catch(() => null);
      const matches = !!secret && getPublicKey(secret) === viewer;
      secret?.fill(0);
      return { value: matches };
    }
    case "unlock":
      await unlockWith(await unsealKey(call.passphrase));
      return { value: await state() };
    case "diagnostics":
      return { value: [...recent] };
    case "fetch": {
      const { url } = call.request;
      const own = OWN_ROUTES.find(([prefix]) => url.startsWith(prefix));
      let community: Community | undefined;
      try {
        community = own
          ? communityOf(url, `https://${self.location.host}`)
          : undefined;
      } catch {
        community = undefined;
      }
      const response = !middleware
        ? locked(call.request)
        : own && !community
          ? badCommunity()
          : own && community && ownKey
            ? await own[1](community, ownKey, call.request)
            : await relayRoute(middleware, call.request);
      return {
        value: response,
        transfer: response.body ? [response.body] : [],
      };
    }
  }
}

/** Upstream's browser host, but reminders (kind 30300) are answered here:
 * it neither decodes nor signs them, and its publish route refuses them. */
async function relayRoute(using: Middleware, request: BrokerRequest) {
  const route = ownKey
    ? reminderRoute(
        request.method,
        request.url,
        `https://${self.location.host}`,
      )
    : undefined;
  if (!route || !ownKey) return serve(using, request);
  const { response, body } = await reminders(ownKey, route, request);
  return (
    response ?? serve(using, { ...request, body: new Response(body).body })
  );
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
