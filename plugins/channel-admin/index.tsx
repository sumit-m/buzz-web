/** "Clear channel" in a channel's menu, in the sidebar and the channel header
 * alike, for its owners and admins, and "Clear conversation" in a DM's, for
 * any of its people: a confirmation dialog with 0.X's wording
 * (`ClearChannelDialog.tsx`), then the relay removes every message in the
 * channel and keeps the channel and its members.
 * The relay tells open apps with a kind 9005 it signs itself, which this
 * build applies (LOCAL DIVERGENCE in src/features/relay/event-access.ts and
 * fold.ts), so the messages disappear at once wherever the channel is open;
 * channel messages are cached per tab only (web/app/persistence.ts), so
 * nothing older comes back after a restart. */
import { useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import type { SidebarRow } from "../../src/features/channel-navigation/sidebar-rows-service";
import type { ChannelSummary } from "../../src/features/relay/contracts";
import { EraserIcon } from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import type { PluginModule } from "../../src/plugins/api";
import { followCommunities, inCommunity } from "../../web/app/community";
import styles from "./ChannelAdmin.module.css";

export function canClear(channel: ChannelSummary) {
  if (channel.channelType === "dm") return true;
  return (
    (channel.viewerRole === "owner" || channel.viewerRole === "admin") &&
    channel.channelType !== "solo" &&
    channel.channelType !== "system"
  );
}

type Target = Readonly<{ id: string; name: string; dm: boolean }>;

/** The menu closes as the item is chosen, so the dialog lives in a host of
 * its own, mounted once, as 0.X's sidebar does it. */
let target: Target | null = null;
const listeners = new Set<() => void>();
const setTarget = (next: Target | null) => {
  target = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

async function clearChannel(channelId: string) {
  const response = await fetch(inCommunity("/api/web/channel/clear"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ channelId }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok)
    throw new Error(
      body.error ?? `Unable to clear it (error ${response.status})`,
    );
}

function ClearChannelDialog() {
  const channel = useSyncExternalStore(subscribe, () => target);
  // The dialog keeps its wording while it animates closed.
  const shown = useRef(channel);
  if (channel) shown.current = channel;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const close = () => {
    if (pending) return;
    setError(undefined);
    setTarget(null);
  };
  const name = !shown.current
    ? ""
    : shown.current.dm
      ? "this conversation"
      : `#${shown.current.name}`;
  const clear = async () => {
    if (!channel) return;
    setPending(true);
    setError(undefined);
    try {
      await clearChannel(channel.id);
      setTarget(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      size="compact"
      open={channel !== null}
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={`Clear all messages in ${name}?`}
      description={`This will permanently remove all messages in ${name}. You cannot undo this action.`}
      actions={
        <>
          <Button type="button" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            data-testid="clear-channel-confirm"
            // 0.X's confirmation look (web/app/theme.css).
            data-zerox-confirm=""
            loading={pending}
            disabled={pending}
            onClick={() => void clear()}
          >
            {pending ? "Clearing…" : "Clear all messages"}
          </Button>
        </>
      }
    >
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

let mounted = false;
function requestClear(channel: ChannelSummary) {
  if (!mounted) {
    mounted = true;
    const host = document.createElement("div");
    host.dataset.clearChannelHost = "";
    document.body.append(host);
    createRoot(host).render(<ClearChannelDialog />);
  }
  setTarget({
    id: channel.id,
    name: channel.name,
    dm: channel.channelType === "dm",
  });
}

export const inject = ["communityReader"];
export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  // A row menu item serves the sidebar's menu and the channel header's alike.
  ctx.reflect.get("sidebarRows")?.register({
    version: 1,
    id: "clear-channel",
    menuItems: (row: SidebarRow) =>
      canClear(row.channel)
        ? [
            {
              id: "clear",
              label:
                row.channel.channelType === "dm"
                  ? "Clear conversation"
                  : "Clear channel",
              // Marks the item red, as 0.X's is (web/app/theme.css).
              icon: <EraserIcon size={14} data-menu-tone="danger" />,
              onSelect: () => requestClear(row.channel),
            },
          ]
        : [],
  });
};
