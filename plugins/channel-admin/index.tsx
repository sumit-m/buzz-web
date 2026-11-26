/** "Clear channel…" in a channel's menu, for its owners and admins: after a
 * confirmation, the relay removes every message in the channel and keeps the
 * channel and its members. Ported from 0.X's `ClearChannelDialog.tsx`.
 * The relay tells open apps with a kind 9005 it signs itself, which this
 * build applies (LOCAL DIVERGENCE in src/features/relay/event-access.ts and
 * fold.ts), so the messages disappear at once wherever the channel is open;
 * channel messages are cached per tab only (web/app/persistence.ts), so
 * nothing older comes back after a restart. */
import { useState } from "react";
import type { ChannelSummary } from "../../src/features/relay/contracts";
import type { PanelProps } from "../../src/features/panels/service";
import { Button } from "../../src/shared/design-system/ui/Button";
import type { PluginModule } from "../../src/plugins/api";
import styles from "./ChannelAdmin.module.css";

export function canClear(channel: ChannelSummary) {
  return (
    (channel.viewerRole === "owner" || channel.viewerRole === "admin") &&
    channel.channelType !== "dm" &&
    channel.channelType !== "solo" &&
    channel.channelType !== "system"
  );
}

function ClearChannel({ channelContext, close }: PanelProps) {
  const [state, setState] = useState<
    | { status: "asking" | "clearing" | "done" }
    | { status: "failed"; message: string }
  >({ status: "asking" });
  if (!channelContext) return null;
  const name = channelContext.channelName;
  const clear = async () => {
    setState({ status: "clearing" });
    try {
      const response = await fetch("/api/web/channel/clear", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channelId: channelContext.channelId }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? `Clearing failed (${response.status})`);
      setState({ status: "done" });
    } catch (error) {
      setState({
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };
  return (
    <div className={styles.panel} data-testid="clear-channel">
      <p className="text-heading">Clear #{name}?</p>
      {state.status === "done" ? (
        <>
          <p className="text-body" role="status">
            #{name} is cleared.
          </p>
          <div className={styles.actions}>
            <Button onClick={close}>Close</Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-body">
            This removes every message in #{name} for everyone, threads and
            files included. The channel and its members stay. It can't be
            undone.
          </p>
          {state.status === "failed" ? (
            <p className={`text-body ${styles.error}`} role="alert">
              {state.message}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button variant="outline-subtle" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              data-testid="clear-channel-confirm"
              loading={state.status === "clearing"}
              disabled={state.status === "clearing"}
              onClick={() => void clear()}
            >
              Clear channel
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export const inject = ["panels"];
export const apply: PluginModule["apply"] = (ctx) => {
  ctx.panels.register({
    id: "clear-channel",
    title: "Clear channel",
    matches: () => false,
    channelMenu: {
      label: "Clear channel…",
      eligible: (channel) => canClear(channel),
    },
    component: ClearChannel,
  });
};
