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
  then loads the app. The app's live stream (`/api/relay/<community>/stream`)
  goes to the broker over the page's own port instead: a browser stopping an
  idle service worker (Firefox, every few minutes) would cut a stream through
  it without the broker hearing, and the lost streams filled the broker's
  eight live slots until the app could no longer connect.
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
  file-for-file in `broker/replacements/`. So far only `project-git.mjs`: a
  browser can't run `git`, and keeps no copy of a repository, so the read
  goes to the repository server (`server/repo-files`, next to the relay)
  with a NIP-98 token for that repository, signed here. The server runs
  upstream's own snapshot reader.
- **Channel cache per tab** (`app/persistence.ts`, an app hook): upstream
  keeps each channel's recent messages, the channel list and profiles in
  IndexedDB for a day. Here they live in the tab's memory; a restart reads
  them from the relay. At start the client deletes what earlier builds left
  in IndexedDB (repository clones, thumbnails, that cache).
- **Our own routes:** `broker/repo-files.ts` answers `/api/web/repo/*` for
  the Files plugin. It signs a token for each repository involved (only the
  worker holds the key) and passes the request on to the repository server:
  - `GET blob?owner&dtag&oid&type`: a file's bytes by blob id, with byte
    ranges for video.
  - `GET dates?owner&dtag`: each file's first and last commit time among
    the clone's 100 commits, for sorting.
  - `POST commit` (multipart: a `plan` JSON plus file parts): renames, adds
    (bytes, or a file from another repository) and deletes as one commit,
    pushed to the relay as the signed-in user.
  - `GET watch?owner&dtag` stays in the worker: a text stream, `head <oid>`
    per push and `reconnect` after the socket comes back.

  Every `/api/web/` route takes `community=<relay origin>`
  (`broker/community.ts`) for the community the app has switched to in
  place; without it, the page's own. The repository server is that
  community's origin (`<origin>/repo-files/`), across origins with CORS.
- **Our own relay sockets** (`broker/relay-socket.ts`): one signed-in socket
  per community's relay, open only while needed, for what the broker has no
  route for: the
  repository-state events (kind 30618) behind `watch`, and
  `POST /api/web/channel/clear` (`broker/channel-admin.ts`), which signs and
  publishes a kind 9010.
- **Live mode:** the app is built with `VITE_BUZZ_LIVE=1`, and the community
  to open is the page's own origin. Other communities join and switch in
  place (upstream's broker serves many relays); our plugins follow the
  selected one (`app/community.ts`).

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
BUZZ_WEB_MINIFY=0 node build.mjs   # readable names in worker stack traces
pnpm run typecheck                 # also type-checks server/repo-files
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
- **Repository reads need the repository server** (`deploy/repo-files`).
  Without it, Files and the upstream Repositories page can't read
  repositories.
- **Overlapping requests can mark the wrong response.** A browser has no async
  context, so a community-refusal hint (`node:async_hooks`) may attach to the
  wrong response.
