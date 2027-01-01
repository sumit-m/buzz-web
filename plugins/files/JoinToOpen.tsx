/** In place of a public channel's repository, for someone who reads the channel
 * without being in it: Git and the file server answer only its people. */
import { useEffect, useSyncExternalStore } from "react";
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { LockOpenIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import styles from "./Files.module.css";

/** Whether the viewer isn't in channel `id`, as their channel list says. */
export function useIsOutside(session: RelaySession, id: string | null) {
  const list = useChannelList(session.channels);
  if (!id || list.status !== "ready") return false;
  const listed = (
    list.channels as readonly {
      id: string;
      viewerMembership?: { joined: boolean };
    }[]
  ).find((channel) => channel.id === id);
  return !listed || listed.viewerMembership?.joined === false;
}

export function JoinToOpen({
  channelId,
  session,
}: {
  channelId: string;
  session: RelaySession;
}) {
  const { channelLifecycle: lifecycle } = session;
  const join = useSyncExternalStore(lifecycle.subscribe, () =>
    lifecycle.joinState(channelId),
  );
  useEffect(() => lifecycle.watchJoin(channelId), [lifecycle, channelId]);
  useEffect(() => {
    void session.channels.resolve?.([channelId]);
  }, [session, channelId]);
  const channel = session.channels.get?.(channelId)?.name;
  return (
    <div className={styles.join}>
      <EmptyState
        icon={<LockOpenIcon aria-hidden="true" />}
        title={`Join ${channel ? `#${channel}` : "its channel"} to open this repository.`}
        description={
          join.status === "requested"
            ? "Join requested"
            : join.status === "failed"
              ? (join.error ?? "Unable to join the channel.")
              : undefined
        }
        action={
          join.status === "requested" ? undefined : (
            <Button
              loading={join.status === "pending"}
              onClick={() => lifecycle.join(channelId)}
              variant="prominent"
            >
              Join
            </Button>
          )
        }
      />
    </div>
  );
}
