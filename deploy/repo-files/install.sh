#!/usr/bin/env bash
# The on-demand repository server for the web client, as a system service
# that runs as no one in particular (systemd's DynamicUser).
#
#   sudo deploy/repo-files/install.sh --system   once: units, folders, env,
#                                                polkit rule, then the code
#   deploy/repo-files/install.sh                 update the code (an admin,
#                                                no sudo; update.sh runs it)
#
# Admins are ADMIN_GROUP (default buzz-agents-admin, from buzz-agents): they
# own /opt/buzz-repo-files and /etc/buzz-repo-files and may restart the
# service.
#   NODE   the Node the service runs (default /opt/buzz-agents/node/bin/node)
#   REPO_FILES_BUILT  an already built repo-files.mjs to install instead of
#                     building here (a server without this checkout's tools)
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
lib=/opt/buzz-repo-files
config=/etc/buzz-repo-files
group="${ADMIN_GROUP:-buzz-agents-admin}"
node_bin="${NODE:-/opt/buzz-agents/node/bin/node}"

if [[ "${1:-}" == "--system" ]]; then
  [[ $EUID == 0 ]] || { echo "install: --system needs sudo" >&2; exit 1; }
  user="${SUDO_USER:?run with sudo from an admin account}"
  getent group "$group" > /dev/null || { echo "install: no group $group (set up buzz-agents first)" >&2; exit 1; }
  [[ -x "$node_bin" ]] || { echo "install: no node at $node_bin (set NODE)" >&2; exit 1; }
  install -d -o root -g "$group" -m 2775 "$lib" "$config"
  home="$(getent passwd "$user" | cut -d: -f6)"
  if [[ ! -f "$config/env" ]]; then
    # The origins the user-unit setup had, if any.
    old="$(grep -s '^BUZZ_RELAY_URLS=' "$home/.config/buzz-repo-files/env" | tail -1 | cut -d= -f2- || true)"
    BUZZ_RELAY_URLS="${BUZZ_RELAY_URLS:-$old}"
    {
      echo "# Each community's public origin on this server, comma-separated; a request's"
      echo "# Host picks one, and tokens are signed for its git URLs."
      echo "BUZZ_RELAY_URLS=${BUZZ_RELAY_URLS:-https://localhost:8443}"
      echo "# CA bundle for a relay on Caddy's local authority (tls internal); remove on a public certificate."
      [[ -f /etc/buzz-agents/ca-bundle.pem ]] && echo "BUZZ_REPO_FILES_CA=/etc/buzz-agents/ca-bundle.pem"
      echo "# BUZZ_REPO_FILES_IDLE_MINUTES=120"
      echo "# BUZZ_REPO_FILES_MAX_CLONES=8"
    } > "$config/env"
    chown "root:$group" "$config/env"
    chmod 664 "$config/env"
  fi
  install -m 644 "$repo/deploy/repo-files/buzz-repo-files.socket" /etc/systemd/system/
  sed "s|@NODE@|$node_bin|" "$repo/deploy/repo-files/buzz-repo-files.service" > /etc/systemd/system/buzz-repo-files.service
  chmod 644 /etc/systemd/system/buzz-repo-files.service
  cat > /etc/polkit-1/rules.d/50-buzz-repo-files.rules << EOF
// Written by deploy/repo-files/install.sh: admins restart the repository server.
polkit.addRule(function (action, subject) {
  if (action.id != "org.freedesktop.systemd1.manage-units") return;
  var unit = action.lookup("unit") || "";
  var verb = action.lookup("verb") || "";
  if ((unit == "buzz-repo-files.service" || unit == "buzz-repo-files.socket") &&
      ["start", "stop", "restart", "try-restart"].indexOf(verb) >= 0 &&
      subject.isInGroup("$group")) {
    return polkit.Result.YES;
  }
});
EOF
  # The user units this replaces.
  uid="$(id -u "$user")"
  sudo -u "$user" XDG_RUNTIME_DIR="/run/user/$uid" \
    systemctl --user disable --now buzz-repo-files.socket buzz-repo-files.service 2> /dev/null || true
  rm -f "$home/.config/systemd/user/buzz-repo-files.socket" "$home/.config/systemd/user/buzz-repo-files.service"
  sudo -u "$user" XDG_RUNTIME_DIR="/run/user/$uid" systemctl --user daemon-reload || true
  systemctl daemon-reload
  sudo -u "$user" REPO_FILES_BUILT="${REPO_FILES_BUILT:-}" "$0"
  systemctl enable --now buzz-repo-files.socket
  echo "repo-files: socket /run/buzz-repo-files/repo-files.sock, env $config/env"
  exit 0
fi

[[ -w "$lib" ]] || { echo "install: $lib isn't writable; run \`sudo $0 --system\` first, or log in again for $group" >&2; exit 1; }
umask 002
if [[ -n "${REPO_FILES_BUILT:-}" ]]; then
  install -m 664 "$REPO_FILES_BUILT" "$lib/repo-files.mjs"
else
  build_node="$repo/bin/node"
  [[ -x "$build_node" ]] || build_node=node
  "$build_node" "$repo/server/repo-files/build.mjs" "$lib" > /dev/null
fi
# A running instance keeps the old code; the next request starts the new one.
systemctl stop buzz-repo-files.service 2> /dev/null || true
echo "repo-files: built into $lib"
