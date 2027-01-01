/** 0.X's shield: the owner moves a repository (history and all) or a Folder
 * to another channel they've joined; that channel's members then have
 * access. A repository's announcement is read only when a channel is
 * picked, so it moves the latest. */
import { failureText } from "../shared/file-server/paths";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import { CheckIcon } from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import styles from "./Files.module.css";
import { loadRepository } from "./repositories";
import { ShieldCheckIcon } from "../shared/icons";
import { moveRepository, useAccessChannels } from "./manage";

/** The shield's menu: the channels the viewer has joined, the current one
 * checked; picking another calls `onPick`. */
export function ChannelMenu({
  current,
  label,
  onPick,
  session,
  title,
}: {
  current: string | null | undefined;
  label: string;
  onPick(channelId: string): Promise<void>;
  session: RelaySession;
  title: string;
}) {
  const channels = useAccessChannels(session);
  const [pending, setPending] = useState(false);
  const notify = useToastNotification();
  if (!channels.length) return null;
  const pick = async (channelId: string) => {
    if (channelId === current) return;
    setPending(true);
    try {
      await onPick(channelId);
    } catch (failure) {
      notify(failureText(failure), "error");
    } finally {
      setPending(false);
    }
  };
  return (
    <span className={styles.access}>
      <MenuRoot>
        <MenuTrigger
          render={
            <IconButton
              variant="ghost"
              size="sm"
              aria-label={label}
              title={title}
              disabled={pending}
              icon={<ShieldCheckIcon size={16} />}
            />
          }
        />
        <MenuPopup align="end">
          <MenuGroup>
            <MenuGroupLabel>{title}</MenuGroupLabel>
            {channels.map((channel) => (
              <MenuItem key={channel.id} onClick={() => void pick(channel.id)}>
                <span className={styles.accessItem}>#{channel.name}</span>
                {channel.id === current ? (
                  <CheckIcon size={16} aria-hidden="true" />
                ) : null}
              </MenuItem>
            ))}
          </MenuGroup>
        </MenuPopup>
      </MenuRoot>
    </span>
  );
}

export function AccessMenu({
  current,
  dtag,
  onMoved,
  owner,
  session,
}: {
  /** The channel it gives access through now. */
  current: string | null | undefined;
  dtag: string;
  onMoved(channelId: string): void;
  owner: string;
  session: RelaySession;
}) {
  return (
    <ChannelMenu
      current={current}
      label="Manage repository access"
      title="Repository access channel"
      session={session}
      onPick={async (channelId) => {
        const detail = await loadRepository(
          session,
          { type: "repo", owner, dtag },
          AbortSignal.timeout(30_000),
        );
        await moveRepository(dtag, detail.entity.event.tags, channelId);
        session.repositories.clearHomes();
        onMoved(channelId);
      }}
    />
  );
}
