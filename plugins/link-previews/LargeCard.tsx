// The large card under a sent message: the page's picture over its title,
// two lines of description and its site, filling the host's large slot.
import { useLayoutEffect } from "react";
import type { LinkPreviewProps } from "../../src/features/conversation/contracts";
import { domainOf } from "../../src/bundled/link-previews/safety";
import { GlobeIcon } from "../../src/shared/design-system/icons";
import { ContentCard } from "../../src/shared/design-system/ui/ContentCard";
import type { Snapshot } from "./snapshots";
import styles from "./LargeCard.module.css";

/** The width over height a large card is drawn at: the shape social cards
 * are made in. */
export const LARGE_ASPECT = 1.91;

export function LargeCard({
  url,
  open,
  report,
  snapshot,
  image,
}: LinkPreviewProps & { snapshot: Snapshot; image: string | undefined }) {
  useLayoutEffect(() => report?.("found"), [report]);
  const domain = domainOf(url);
  const site =
    snapshot.site && snapshot.site.toLowerCase() !== domain.toLowerCase()
      ? `${snapshot.site} · ${domain}`
      : domain;
  return (
    <ContentCard
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ width: "100%", height: "100%" }}
      onClick={(event) => {
        if (
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          open()
        )
          event.preventDefault();
      }}
    >
      <span className={styles.card}>
        <span className={styles.picture}>
          {image ? (
            <img src={image} alt="" loading="lazy" />
          ) : (
            <GlobeIcon size={28} aria-hidden="true" />
          )}
        </span>
        <span className={styles.words}>
          <span className={styles.title}>{snapshot.title || domain}</span>
          {snapshot.description && (
            <span className={styles.description}>{snapshot.description}</span>
          )}
          <bdi className={styles.site} dir="ltr">
            {site}
          </bdi>
        </span>
      </span>
    </ContentCard>
  );
}
