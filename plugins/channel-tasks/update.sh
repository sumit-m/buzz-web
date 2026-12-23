#!/usr/bin/env bash
# Takes the Channel Tasks plugin from a commit of sumit-m/buzz-tasks: builds
# it there and writes plugin.js and manifest.json here.
#
#   plugins/channel-tasks/update.sh [commit]   (default: the checkout's HEAD)
#
# Sources (override with the variable):
#   BUZZ_TASKS_SRC   sumit-m/buzz-tasks checkout, after `pnpm install`
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
checkout="${BUZZ_TASKS_SRC:-$HOME/src/buzz-tasks}"
commit="$(git -C "$checkout" rev-parse --verify "${1:-HEAD}^{commit}")"

# Inside the checkout, where the build finds its packages.
work="$(mktemp -d -p "$checkout" .taken-XXXXXX)"
trap 'rm -rf "$work"' EXIT
git -C "$checkout" archive "$commit" | tar -x -C "$work"
(cd "$work" && node build.mjs)
{
  echo "// Built from github.com/sumit-m/buzz-tasks at ${commit:0:7} by update.sh: change it there."
  echo "// biome-ignore-all lint: built"
  echo "// biome-ignore-all format: built"
  cat "$work/dist/plugin.js"
} > "$here/plugin.js"
cp "$work/dist/manifest.json" "$here/manifest.json"
