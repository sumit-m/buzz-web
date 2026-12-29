#!/usr/bin/env bash
# Take an upstream buzz-app update into the web client and publish it.
#
#   deploy/update.sh            merge upstream/main, then build, test, publish, check
#   deploy/update.sh --no-pull  rebuild and publish the current checkout
#
# Publishing copies the build into web/dist, which Caddy serves, with
# index.html and sw.js last so no page loads a half-published client.
# The smoke check needs BUZZ_WEB_CHECK_KEY (a file with a member's private
# key) and checks BUZZ_WEB_ORIGIN (default https://localhost:8443).
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo"
# shellcheck disable=SC1091
source bin/activate-hermit >/dev/null

pull=1
[[ "${1:-}" == "--no-pull" ]] && pull=0

if ((pull)); then
  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "update: the working tree has changes; commit them first" >&2
    exit 1
  fi
  git fetch upstream main
  before="$(git rev-parse HEAD)"
  if ! git merge --no-edit upstream/main; then
    echo "update: the merge stopped on conflicts; resolve them, commit, then rerun with --no-pull" >&2
    exit 1
  fi
  broker_changes="$(git diff --name-only "$before" HEAD -- browser-host/ index.html vite.config.ts | grep -v '\.test\.' || true)"
  if [[ -n "$broker_changes" ]]; then
    echo "update: upstream changed files the web host wraps; check that their Node imports still have shims (web/vite.config.ts):"
    sed 's/^/  /' <<<"$broker_changes"
  fi
  # The upstream internals our plugins rely on (plugins/README.md, "What
  # they need from the host").
  plugin_changes="$(git diff --name-only "$before" HEAD -- \
    src/features/messages/message-tokens.ts src/features/relay/messages.ts \
    src/features/messages/attachment-draft.ts src/features/messages/reply-target.ts \
    src/features/messages/MessageComposer.tsx src/features/messages/MessageRow.tsx \
    src/features/messages/Messages.module.css src/features/conversation/contracts.ts \
    src/app/services.ts src/bundled/index.ts \
    src/features/repos/git.ts src/features/repos/destinations.ts \
    src/features/repos/routes.ts src/features/relay/persistence.ts \
    src/features/relay/service.ts src/features/relay/event-access.ts \
    src/features/relay/fold.ts src/features/relay/session.ts \
    src/features/relay/unread.ts src/features/relay/direct-messages.ts \
    src/bundled/repos/RepoPage.tsx src/shared/design-system/ui/Avatar.tsx \
    src/shared/design-system/styles/tokens.css \
    src/features/messages/useFloatingActionBar.ts src/app/shell/AppShell.tsx \
    src/app/shell/ProfileButton.tsx src/app/App.tsx \
    src/features/communities/CommunityPicker.tsx \
    src/bundled/channels/ChannelInventory.tsx \
    src/bundled/channels/ChannelLifecycleMenu.tsx \
    src/bundled/channels/ChannelHeaderIdentity.tsx \
    src/bundled/channels/ChannelMembersDialog.tsx \
    src/bundled/channels/SoloHeading.tsx \
    src/bundled/channels/sidebar-sections.ts \
    src/features/messages/ComposerAttachments.tsx \
    src/features/messages/composer-annotations.ts \
    src/features/conversation/ComposerCompletions.tsx \
    src/features/conversation/completion.ts \
    src/app/shell/PageNavigation.tsx \
    src/bundled/channels/ChannelLifecycleDialog.tsx \
    src/shared/design-system/icons/index.ts \
    src/features/messages/ChannelTimeline.tsx \
    src/bundled/channels/ChannelsPage.tsx | grep -v '\.test\.' || true)"
  if [[ -n "$plugin_changes" ]]; then
    echo "update: upstream changed files our plugins rely on; check the composer panel, generated media, the Files page and the 0.X look (web/app/theme.css) in the app (plugins/README.md):"
    sed 's/^/  /' <<<"$plugin_changes"
  fi
fi

pnpm install --frozen-lockfile
(cd web && pnpm install --ignore-workspace --frozen-lockfile && pnpm run typecheck && pnpm run test)

staging="$repo/web/dist.next"
rm -rf "$staging"
BUZZ_WEB_OUT="$staging" node web/build.mjs
# The repository server (deploy/files), when this host runs it.
if [[ -f /etc/systemd/system/buzz-files.socket ]]; then
  deploy/files/install.sh
fi
# The Terminal's service (deploy/terminal), the same way.
if [[ -f /etc/systemd/system/buzz-terminal.socket ]]; then
  deploy/terminal/install.sh
fi

mkdir -p web/dist
rsync -a --exclude index.html --exclude sw.js "$staging"/ web/dist/
cp "$staging/index.html" "$staging/sw.js" web/dist/
rsync -a --delete "$staging"/ web/dist/
rm -rf "$staging"
echo "update: published web/dist"

if [[ -n "${BUZZ_WEB_CHECK_KEY:-}" ]]; then
  node web/check.mjs "${BUZZ_WEB_ORIGIN:-https://localhost:8443}" --secret-file "$BUZZ_WEB_CHECK_KEY"
else
  echo "update: set BUZZ_WEB_CHECK_KEY to smoke-check the published client"
fi
