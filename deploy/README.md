# Deploy

The web client and the relay on one HTTPS origin, behind Caddy.

- **`Caddyfile`:** serves `web/dist` (page loads of `/` and of invite links,
  `/invite/<code>`, get the client, which starts the join), passes `/buzz-files/*` to the
  repository server's socket, `/buzz-terminal/*` to the Terminal's and
  `/server-agents/*` to buzz-agents' API (the Server agents plugin), and proxies everything else to the relay:
  WebSocket upgrades, NIP-11, `/media`, `/git` and the relay's HTTP API.
  - `BUZZ_DOMAINS` sets the domains, one per community, space-separated
    (default `localhost`).
  - `BUZZ_IP` (optional) is the server's IP address, for communities at it,
    with or without a port. Its certificate comes from Let's Encrypt, lasts
    six days and covers every port.
  - `BUZZ_TLS` is `internal` (Caddy's local authority, the default) or
    `acme` (Let's Encrypt, with no account email).
- **`compose.web.yml`:** an override for the relay's compose stack
  (`deploy/compose/` in the relay repo). It mounts the Caddyfile and the
  built client into its `caddy` service, and binds Caddy to `127.0.0.1` unless
  `CADDY_BIND` says otherwise. Set these in the stack's `.env`:
  - `BUZZ_WEB_CADDYFILE=<this folder>/Caddyfile`
  - `BUZZ_WEB_DIST=<repo>/web/dist`
  - `RELAY_URL=wss://<domain>[:port]`, `BUZZ_MEDIA_BASE_URL=https://<domain>[:port]/media`
    and `BUZZ_CORS_ORIGINS=https://<domain>[:port]`
  - `BUZZ_FILES_RUN` (optional): the folder holding the repository
    server's socket, mounted into Caddy (default `/run/buzz-files`).
  - `BUZZ_TERMINAL_RUN` (optional): the folder holding the Terminal's socket,
    mounted into Caddy (default `/run/buzz-terminal`).
  - `BUZZ_AGENTS_API_RUN` (optional): the folder holding buzz-agents' API
    socket (`sudo buzz-agents install` sets it up), mounted into Caddy
    (default `/run/buzz-agents-api`).
- **`files/`:** the web client's repository server
  (`server/files`), on demand, as a system service with a throwaway
  user (`DynamicUser`) and the agents' sandbox. `sudo install.sh --system`
  once installs the units `buzz-files.socket` and `.service`, a polkit
  rule letting the `buzz-agents-admin` group restart it, and (first time)
  `/etc/buzz-files/env` naming each community's origin
  (`BUZZ_RELAY_URLS`, comma-separated; a request's `Host` picks one, any
  other host is refused; on `tls internal`, `BUZZ_FILES_CA`). systemd starts the server on the
  first request to `/buzz-files/*`, which Caddy passes to the socket.
  `install.sh` (an admin, no sudo) builds the code into
  `/opt/buzz-files`.
  - Clones: bare, shallow (101 commits), in `/var/cache/buzz-files`, at
    most 8 (`BUZZ_FILES_MAX_CLONES`), each removed 120 minutes after
    its last use (`BUZZ_FILES_IDLE_MINUTES`); all at start and exit.
    The server exits once it holds none, and the socket starts it again.
  - Access: every request carries the user's NIP-98 token for the
    repository, which the server hands to the relay with each git call; a
    shared clone is served only for a token the relay accepted in the last
    50 s. The server holds no key.
- **`terminal/`:** the service behind the web client's Terminal
  (`server/terminal`), which runs the `buzz` commands members type.
  `sudo install.sh --system` once, after `files/`: it reads the communities
  from `/etc/buzz-files/env` and runs `/opt/buzz-agents/bin/buzz`. Its socket
  starts it on the first command, and it exits after 5 minutes without one.
  - It has a user of its own only while it runs (`DynamicUser`), sees no
    Folder, home or key, writes nothing, and gets 1 GB of memory and one CPU.
  - Access: only members the relay confirms run anything, one command each at
    a time, for at most 2 minutes and 1 MB of output. What a command signs is
    signed in the member's browser, so it can do what they can.
  - Off for everyone: `sudo systemctl disable --now buzz-terminal.socket`
    (`buzz-server terminal off`). The app then hides it, and it stays off
    through updates.
- **`update.sh`:** merges `upstream/main`, then runs install, type-check and
  tests, builds, publishes into `web/dist`, reinstalls the repository server
  where it is installed, and smoke-checks the result. `--no-pull` rebuilds
  the current checkout.

- **`community.mjs`:** communities through the relay's operator API (NIP-98,
  signed by a key in `RELAY_OPERATOR_PUBKEYS`; `BUZZ_OPERATOR_KEY` names a
  file holding it, `BUZZ_OPERATOR_API` the relay origin, default
  `https://<host>`):
  - `create <host> --owner <npub>` (or `--new-owner`, which prints a new key
    once) creates the community with that owner and prints a single-use
    invite link (`BUZZ_INVITE_TTL`, default a day).
  - `invite <host> --owner <npub>` prints another one, minted as that owner.
  - `transfer <host> --from <npub> --to <npub>` changes the owner; the old one
    stays a member.

  The first owner opens the link, enters a name and the code, then picks I
  already have a key. The relay finds them already a member, so the invite
  stays unused; they revoke it in Settings → Membership → Links.

```sh
docker compose --env-file .env -f compose.yml -f compose.caddy.yml \
  -f <repo>/deploy/compose.web.yml up -d --wait
```

## Local TLS

`tls internal` certificates come from Caddy's own authority, which browsers
don't trust until it's imported. The phase 4 steps in the spec cover this.
Headless checks pass `--ignore-certificate-errors` instead.

Use `localhost` as the domain locally. glibc doesn't resolve `*.localhost`
without an `/etc/hosts` entry, so Linux tools and agents couldn't reach
`buzz.localhost`.
