#!/usr/bin/env bash
# Installs or updates the on-demand repository server for the web client:
# builds server/repo-files into ~/.local/lib/buzz-repo-files, installs the
# user socket and service units, and (first time) an env file naming the
# relay. Run from the buzz-web checkout:  deploy/repo-files/install.sh
#   NODE   the Node binary the service runs (default: `command -v node`)
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
lib="$HOME/.local/lib/buzz-repo-files"
config="$HOME/.config/buzz-repo-files"
units="$HOME/.config/systemd/user"
node_bin="${NODE:-$(command -v node)}"
[[ -x "$node_bin" ]] || { echo "install: no node (set NODE)" >&2; exit 1; }

node "$repo/server/repo-files/build.mjs" "$lib" >/dev/null
mkdir -p "$config" "$units" "$HOME/.local/state/buzz-repo-files"
chmod 700 "$config" "$HOME/.local/state/buzz-repo-files"
if [[ ! -f "$config/env" ]]; then
  {
    echo "# Each community's public origin on this server, comma-separated; a request's"
    echo "# Host picks one, and tokens are signed for its git URLs."
    echo "BUZZ_RELAY_URLS=${BUZZ_RELAY_URLS:-${BUZZ_RELAY_URL:-https://localhost:8443}}"
    echo "# CA bundle for a relay on Caddy's local authority (tls internal); remove on a public certificate."
    [[ -f "$HOME/.config/buzz-agents/ca-bundle.pem" ]] &&
      echo "BUZZ_REPO_FILES_CA=$HOME/.config/buzz-agents/ca-bundle.pem"
    echo "# BUZZ_REPO_FILES_IDLE_MINUTES=120"
    echo "# BUZZ_REPO_FILES_MAX_CLONES=8"
  } > "$config/env"
  chmod 600 "$config/env"
fi
install -m 644 "$repo/deploy/repo-files/buzz-repo-files.socket" "$units/"
sed "s|@NODE@|$node_bin|" "$repo/deploy/repo-files/buzz-repo-files.service" > "$units/buzz-repo-files.service"
systemctl --user daemon-reload
systemctl --user enable --now buzz-repo-files.socket
# A running instance keeps the old code; the next request starts the new one.
systemctl --user stop buzz-repo-files.service 2>/dev/null || true
echo "repo-files: socket $HOME/.local/state/buzz-repo-files/repo-files.sock, node $node_bin"
