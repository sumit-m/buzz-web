/** A DM's header avatar: the person (or agent) the DM is with, as its sidebar
 * row shows them, where upstream's member avatars leave agents out and so
 * show only the viewer. Used by a LOCAL DIVERGENCE in
 * src/bundled/channels/ChannelsPage.tsx; styled in theme.css. */
import { useSyncExternalStore } from "react";
import { usePresenceStatus } from "../../src/features/presence/react";
import type { ChannelSummary } from "../../src/features/relay/contracts";
import type { RelaySession } from "../../src/features/relay/session";
import { avatarMedia } from "../../src/shared/avatar-source";
import { Avatar } from "../../src/shared/design-system/ui/Avatar";
import { useArchived } from "./archived";

export function DmHeaderAvatar({
  channel,
  session,
}: {
  channel: ChannelSummary;
  session: RelaySession;
}) {
  const profiles = useSyncExternalStore(
    session.profiles.subscribe,
    session.profiles.snapshot,
    session.profiles.snapshot,
  );
  const peer = channel.participants?.[0];
  const profile = peer ? profiles.get(peer) : undefined;
  const presence = usePresenceStatus(peer ? session.presence : undefined, peer);
  // Grey while it's archived here (a disabled server agent).
  const archived = useArchived(session.archives, peer ?? "");
  // 0.X's DM header: a 32px avatar with its presence, 10px before the name.
  return (
    <span
      data-dm-identity=""
      data-dm-header=""
      data-archived={archived || undefined}
    >
      <Avatar
        src={avatarMedia(profile?.picture, session.media)}
        alt=""
        fallback={channel.name}
        size="fill"
        shape={profile?.isAgent ? "squircle" : "circle"}
        statusBadge={presence === "unknown" ? undefined : presence}
      />
    </span>
  );
}
