#!/usr/bin/env bash
# The web app's Terminal, as a system service that starts on demand. It needs
# the file server (deploy/files), whose list of communities it reads.
#
#   sudo deploy/terminal/install.sh --system   once: units and folders, then
#                                              the code; on from then
#   deploy/terminal/install.sh                 update the code (an admin, no
#                                              sudo; update.sh runs it)
#
# Turned off (`systemctl disable --now buzz-terminal.socket`, or
# `buzz-server terminal off`), it stays off when this runs again.
#   ADMIN_GROUP     default buzz-agents-admin, from buzz-agents
#   NODE            the Node it runs (default /opt/buzz-agents/node/bin/node)
#   TERMINAL_BUILT  an already built terminal.mjs to install instead of
#                   building here (a server without this checkout's tools)
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
lib=/opt/buzz-terminal
units=/etc/systemd/system
group="${ADMIN_GROUP:-buzz-agents-admin}"
node_bin="${NODE:-/opt/buzz-agents/node/bin/node}"

if [[ "${1:-}" == "--system" ]]; then
  [[ $EUID == 0 ]] || { echo "install: --system needs sudo" >&2; exit 1; }
  user="${SUDO_USER:?run with sudo from an admin account}"
  [[ -f /etc/buzz-files/env ]] || { echo "install: no /etc/buzz-files/env (run deploy/files/install.sh --system first)" >&2; exit 1; }
  [[ -x "$node_bin" ]] || { echo "install: no node at $node_bin (set NODE)" >&2; exit 1; }
  first=1
  [[ ! -f "$units/buzz-terminal.socket" ]] || first=
  install -d -o root -g "$group" -m 2775 "$lib"
  # Caddy mounts the socket's folder, so it is there even while this is off.
  echo "d /run/buzz-terminal 0750 root root -" > /etc/tmpfiles.d/buzz-terminal.conf
  systemd-tmpfiles --create /etc/tmpfiles.d/buzz-terminal.conf
  install -m 644 "$repo/deploy/terminal/buzz-terminal.socket" "$units/"
  sed "s|@NODE@|$node_bin|" "$repo/deploy/terminal/buzz-terminal.service" > "$units/buzz-terminal.service"
  chmod 644 "$units/buzz-terminal.service"
  dropin="$units/buzz-terminal.service.d"
  if [[ -f /etc/buzz-agents/ca-bundle.pem ]]; then
    install -d -m 755 "$dropin"
    printf '%s\n' "# Written by deploy/terminal/install.sh: Caddy's local authority." \
      "[Service]" "Environment=NODE_EXTRA_CA_CERTS=/etc/buzz-agents/ca-bundle.pem" > "$dropin/ca.conf"
    chmod 644 "$dropin/ca.conf"
  else
    rm -f "$dropin/ca.conf"
  fi
  cat > /etc/polkit-1/rules.d/50-buzz-terminal.rules << EOF
// Written by deploy/terminal/install.sh: admins restart the terminal's service.
polkit.addRule(function (action, subject) {
  if (action.id != "org.freedesktop.systemd1.manage-units") return;
  var verb = action.lookup("verb") || "";
  if (action.lookup("unit") == "buzz-terminal.service" &&
      ["start", "stop", "restart", "try-restart"].indexOf(verb) >= 0 &&
      subject.isInGroup("$group")) {
    return polkit.Result.YES;
  }
});
EOF
  systemctl daemon-reload
  sudo -u "$user" TERMINAL_BUILT="${TERMINAL_BUILT:-}" "$0"
  if [[ -n "$first" ]]; then
    systemctl enable --now buzz-terminal.socket
  elif systemctl is-enabled -q buzz-terminal.socket; then
    systemctl restart buzz-terminal.socket
  fi
  echo "terminal: $(systemctl is-active buzz-terminal.socket), socket /run/buzz-terminal/terminal.sock"
  exit 0
fi

[[ -w "$lib" ]] || { echo "install: $lib isn't writable; run \`sudo $0 --system\` first, or log in again for $group" >&2; exit 1; }
umask 002
if [[ -n "${TERMINAL_BUILT:-}" ]]; then
  install -m 664 "$TERMINAL_BUILT" "$lib/terminal.mjs"
else
  build_node="$repo/bin/node"
  [[ -x "$build_node" ]] || build_node=node
  "$build_node" "$repo/server/terminal/build.mjs" "$lib" > /dev/null
fi
# A running instance keeps the old code; the next command starts the new one.
systemctl stop buzz-terminal.service 2> /dev/null || true
echo "terminal: built into $lib"
