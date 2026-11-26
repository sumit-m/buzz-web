# Web host

Buzz in a browser with nothing installed: upstream's app, plus upstream's
`browser-host/` broker running in the browser instead of the Vite dev server.

```
page ── /api/relay/* ──> service worker (sw.js) ──port──> shared worker (broker)
                                                             │ relay WebSocket, NIP-98 HTTP,
                                                             │ media, uploads, git reads
                                                             └─ key unlocked from IndexedDB
```

- **`broker/client.ts`** replaces `src/main.tsx` as the page entry. It registers
  the service worker and starts the broker. It also asks for the passphrase,
  then loads the app.
- **`broker/sw.ts`** forwards the UI's same-origin `/api/relay/*` and
  `/api/builderlab/*` requests to the broker. It holds no state. Pages hand it
  a new port whenever it restarts.
- **`broker/worker.ts`** is a shared worker, one per browser profile while a
  Buzz tab is open. It runs `relayBrokerPlugin` from
  `browser-host/relay-broker.mjs` unchanged, feeding it fetch requests through
  `broker/bridge.ts`.
- **`broker/vault.ts`** keeps the key in IndexedDB, AES-GCM encrypted under a
  PBKDF2 passphrase key.

## How upstream code runs here

`vite.config.ts` wraps the upstream config:

- **Node built-ins:** each `node:*` module the broker imports resolves to a
  stand-in in `broker/shims/`:
  - `node:fs` is an in-memory file system for upload spools;
  - programs fail with `ENOENT`, as on a machine without them;
  - `undici` is the platform `fetch`.
- **Replaced files:** files that can't run in a browser are swapped
  file-for-file in `broker/replacements/`. So far only `project-git.mjs`, now
  isomorphic-git into a per-repo IndexedDB clone.
- **Live mode:** the app is built with `VITE_BUZZ_LIVE=1`, and the community
  to open is the page's own origin.

- **App hooks:** where our plugins need something upstream has no extension
  point for, `APP_HOOKS` answers one upstream import with a module in `app/`
  that re-exports upstream's and adds one change: `bundled.ts` adds
  `plugins/` to the bundled plugin list, and `message-tokens.ts` lets a
  plugin add tags to an outgoing message. The build fails if upstream stops
  making that import. See [plugins/README.md](../plugins/README.md).

So an upstream change to `browser-host/` usually needs no work here. When it
adds a Node import, add or extend a shim. `deploy/update.sh` lists those files
after each merge.

Shims return what Node would without the resource. Two features degrade:

- **Video preparation:** there's no ffmpeg, so the broker answers 503
  `ffmpeg`, as upstream does on a machine without it.
- **Desktop agent library and local archive:** the library is empty and the
  archive unavailable. Agents run on the server, and the app finds them as
  relay members by their profiles.

## Commands

```sh
pnpm install --ignore-workspace   # in web/
pnpm run typecheck && pnpm run test
node build.mjs                     # → web/dist, served by deploy/Caddyfile
node check.mjs https://localhost:8443 --secret-file <key file> \
  [--channel <name>] [--image <file>] [--repo <owner hex>/<dtag>]
```

`pnpm run test` also runs the plugins' tests. `check.mjs` is a
headless-Chromium journey. It covers unlock, the app,
sending, uploads, a repo read, a second tab sharing the broker, and reload and
unlock. It prints each step, the broker routes that answered, and the broker's
recent warnings.

## Limits

- Needs shared workers, module workers and transferable streams: current
  Chrome, Edge and Firefox. Safari lacks transferable streams.
- **The page must be served over HTTPS.** The app only accepts `wss://` or
  `https://` relays, and the relay is the page's own origin.
- A new build starts a new broker worker (its URL is hashed). Tabs from the
  old build keep the old one until they close.
- **Overlapping requests can mark the wrong response.** A browser has no async
  context, so a community-refusal hint (`node:async_hooks`) may attach to the
  wrong response.
