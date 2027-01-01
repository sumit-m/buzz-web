import { XIcon } from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { AssetThumb, assetSubtitle } from "../shared/generated/Assets";
import type { AssetEntry } from "../shared/generated/handles";
import { Hint } from "../shared/Hint";
import styles from "./Panel.module.css";

/** The Voice menu's id (imagine-agent); only its tiles are round. */
const VOICE_CONTROL = "voice";

/** A prompt `@handle` as a tile above the composer: the asset's image, or a
 * dashed "Not found". */
export function HandleTile({
  entry,
  handle,
  onRemove,
}: {
  entry: AssetEntry | undefined;
  handle: string;
  /** Takes every `@handle` out of the prompt. */
  onRemove: () => void;
}) {
  const title = entry
    ? `${assetSubtitle(entry.option)} · ${entry.option.label}`
    : `@${handle} · not found`;
  const round = entry?.control.id === VOICE_CONTROL;
  return (
    <div className={styles.tileItem}>
      <Hint text={title}>
        <div
          className={`${styles.tile} ${round ? styles.round : ""} ${entry ? "" : styles.missing}`}
          data-testid={`composer-handle-tile-${handle}`}
        >
          {entry ? (
            <>
              <AssetThumb option={entry.option} size="fill" />
              <span className={`text-caption ${styles.tileLabel}`}>
                @{handle}
              </span>
            </>
          ) : (
            <>
              <span className="text-caption">@{handle}</span>
              <span className={`text-caption ${styles.subtle}`}>Not found</span>
            </>
          )}
        </div>
      </Hint>
      <span className={styles.tileRemove}>
        <IconButton
          size="xs"
          shape="round"
          variant="media"
          type="button"
          aria-label={`Remove @${handle}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onRemove}
          icon={<XIcon />}
        />
      </span>
    </div>
  );
}
