#!/usr/bin/env bash
# The web app's file server (repositories and Folders), as a system service
# running as its own user, buzz-files, which owns every Folder file.
#
#   sudo deploy/files/install.sh --system   once: user, units, folders, env,
#                                           polkit rule, then the code
#   deploy/files/install.sh                 update the code (an admin, no
#                                           sudo; update.sh runs it)
#
# Admins are ADMIN_GROUP (default buzz-agents-admin, from buzz-agents): they
# own /opt/buzz-files and /etc/buzz-files and may restart the service.
#   NODE         the Node it runs (default /opt/buzz-agents/node/bin/node,
#                from `buzz-harness node`)
#   FILES_BUILT  an already built files.mjs to install instead of building
#                here (a server without this checkout's tools)
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
lib=/opt/buzz-files
config=/etc/buzz-files
group="${ADMIN_GROUP:-buzz-agents-admin}"
node_bin="${NODE:-/opt/buzz-agents/node/bin/node}"

if [[ "${1:-}" == "--system" ]]; then
  [[ $EUID == 0 ]] || { echo "install: --system needs sudo" >&2; exit 1; }
  user="${SUDO_USER:?run with sudo from an admin account}"
  getent group "$group" > /dev/null || { echo "install: no group $group (set up buzz-agents first)" >&2; exit 1; }
  [[ -x "$node_bin" ]] || { echo "install: no node at $node_bin (set NODE)" >&2; exit 1; }
  install -d -o root -g "$group" -m 2775 "$lib" "$config"
  # The service's own user (it was a DynamicUser before Folders).
  getent passwd buzz-files > /dev/null ||
    useradd --system --user-group --no-create-home --home-dir /nonexistent \
      --shell /usr/sbin/nologin buzz-files
  if [[ ! -f "$config/env" ]]; then
    {
      echo "# Each community's public origin on this server, comma-separated; a request's"
      echo "# Host picks one, and tokens are signed for its git URLs."
      echo "BUZZ_RELAY_URLS=${BUZZ_RELAY_URLS:-https://localhost:8443}"
      echo "# CA bundle for a relay on Caddy's local authority (tls internal); remove on a public certificate."
      [[ -f /etc/buzz-agents/ca-bundle.pem ]] && echo "BUZZ_FILES_CA=/etc/buzz-agents/ca-bundle.pem"
      echo "# BUZZ_FILES_IDLE_MINUTES=120"
      echo "# BUZZ_FILES_MAX_CLONES=8"
    } > "$config/env"
    chown "root:$group" "$config/env"
    chmod 664 "$config/env"
  fi
  install -m 644 "$repo/deploy/files/buzz-files.socket" /etc/systemd/system/
  sed "s|@NODE@|$node_bin|" "$repo/deploy/files/buzz-files.service" > /etc/systemd/system/buzz-files.service
  chmod 644 /etc/systemd/system/buzz-files.service
  # Folders (server/files/folders.ts), when this server has them: the
  # registry and root buzz-agents keeps, and their group; agents reach a
  # Folder through its ACL (buzz-agents folder-access), not the group.
  dropin=/etc/systemd/system/buzz-files.service.d
  if getent group buzz-folders > /dev/null; then
    # The root and each community directory are the service's: only it adds
    # Folders. setgid keeps the group on everything below. A community's
    # directory is closed to others (2750): folder-access lets its Folders'
    # agents pass through, so none lists another community's Folders.
    install -d -o buzz-files -g buzz-folders -m 2755 /srv/buzz-folders
    find /srv/buzz-folders -mindepth 1 -maxdepth 1 -type d \
      -exec chown buzz-files:buzz-folders {} + -exec chmod 2750 {} +
    # The Folders list, readable by agents.
    install -d -o buzz-files -g buzz-files -m 755 /var/lib/buzz-folders
    install -d -m 755 "$dropin"
    {
      echo "# Written by deploy/files/install.sh: Folders."
      echo "[Service]"
      echo "SupplementaryGroups=buzz-folders"
      echo "ReadWritePaths=-/srv/buzz-folders /var/lib/buzz-folders"
      echo "UMask=0007"
      echo "Environment=BUZZ_FOLDERS=/var/lib/buzz-folders/folders.json"
      echo "Environment=BUZZ_FOLDERS_ROOT=/srv/buzz-folders"
      if [[ -f /etc/buzz-agents/ca-bundle.pem ]]; then
        echo "Environment=NODE_EXTRA_CA_CERTS=/etc/buzz-agents/ca-bundle.pem"
      fi
    } > "$dropin/folders.conf"
    chmod 644 "$dropin/folders.conf"
  else
    rm -f "$dropin/folders.conf"
  fi
  cat > /etc/polkit-1/rules.d/50-buzz-files.rules << EOF
// Written by deploy/files/install.sh: admins restart the repository server.
polkit.addRule(function (action, subject) {
  if (action.id != "org.freedesktop.systemd1.manage-units") return;
  var unit = action.lookup("unit") || "";
  var verb = action.lookup("verb") || "";
  if ((unit == "buzz-files.service" || unit == "buzz-files.socket") &&
      ["start", "stop", "restart", "try-restart"].indexOf(verb) >= 0 &&
      subject.isInGroup("$group")) {
    return polkit.Result.YES;
  }
});
EOF
  systemctl daemon-reload
  sudo -u "$user" FILES_BUILT="${FILES_BUILT:-}" "$0"
  systemctl enable --now buzz-files.socket
  echo "files: socket /run/buzz-files/files.sock, env $config/env"
  exit 0
fi

[[ -w "$lib" ]] || { echo "install: $lib isn't writable; run \`sudo $0 --system\` first, or log in again for $group" >&2; exit 1; }
umask 002
if [[ -n "${FILES_BUILT:-}" ]]; then
  install -m 664 "$FILES_BUILT" "$lib/files.mjs"
else
  build_node="$repo/bin/node"
  [[ -x "$build_node" ]] || build_node=node
  "$build_node" "$repo/server/files/build.mjs" "$lib" > /dev/null
fi
# A running instance keeps the old code; the next request starts the new one.
systemctl stop buzz-files.service 2> /dev/null || true
echo "files: built into $lib"
