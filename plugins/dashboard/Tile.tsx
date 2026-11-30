// The server icon in the account row, for the community's owner only: it
// opens the Dashboard, and shows a dot when something needs the owner.
import { useEffect, useSyncExternalStore } from "react";
import type { CommunityReader } from "../../src/features/communities/service";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import type { AccountTileProps } from "../../web/app/account-tile";
import { communityOrigin } from "../../web/app/community";
import { attentionOf, subscribeAttention, watchAttention } from "./attention";
import { ServerIcon } from "../../src/shared/design-system/icons";
import styles from "./Dashboard.module.css";

export function createTile(
  reader: Pick<CommunityReader, "subscribe" | "snapshot">,
  pageKey: string,
  open: () => void,
) {
  return function DashboardTile({ selected }: AccountTileProps) {
    const community = useSyncExternalStore(reader.subscribe, communityOrigin);
    useEffect(() => watchAttention(community), [community]);
    const attention = useSyncExternalStore(subscribeAttention, () =>
      attentionOf(community),
    );
    if (!attention.owner) return null;
    return (
      <span className={styles.tile} data-selected={selected === pageKey}>
        <IconButton
          aria-label={
            attention.reasons.length
              ? `Dashboard: ${attention.reasons.join(", ")}`
              : "Dashboard"
          }
          aria-current={selected === pageKey ? "page" : undefined}
          icon={<ServerIcon />}
          onClick={open}
        />
        {attention.reasons.length > 0 && (
          <span className={styles.dot} aria-hidden />
        )}
      </span>
    );
  };
}
