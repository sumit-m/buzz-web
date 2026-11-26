# Deploy

The web client and the relay on one HTTPS origin, behind Caddy.

- **`Caddyfile`:** serves `web/dist` and proxies everything else to the relay:
  WebSocket upgrades, NIP-11, `/media`, `/git` and the relay's HTTP API.
  - `BUZZ_DOMAIN` sets the host name (default `localhost`).
  - `BUZZ_TLS` is `internal` (Caddy's local authority, the default) or the
    ACME email for Let's Encrypt.
- **`compose.web.yml`:** an override for the relay's compose stack
  (`deploy/compose/` in the relay repo). It mounts the Caddyfile and the
  built client into its `caddy` service, and binds Caddy to `127.0.0.1` unless
  `CADDY_BIND` says otherwise. Set these in the stack's `.env`:
  - `BUZZ_WEB_CADDYFILE=<this folder>/Caddyfile`
  - `BUZZ_WEB_DIST=<repo>/web/dist`
  - `RELAY_URL=wss://<domain>[:port]`, `BUZZ_MEDIA_BASE_URL=https://<domain>[:port]/media`
    and `BUZZ_CORS_ORIGINS=https://<domain>[:port]`
- **`update.sh`:** merges `upstream/main`, then runs install, type-check and
  tests, builds, publishes into `web/dist`, and smoke-checks the result.
  `--no-pull` rebuilds the current checkout.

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
