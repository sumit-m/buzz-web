/** How an agent's assets (mage characters and references, imagine voices)
 * look in the panel's menus, the `@` suggestions and the tiles above the
 * composer. Ported from 0.X's `HarnessAssets.tsx`. */
import { Hint } from "../shared/Hint";
import { useState } from "react";
import { XIcon } from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import type { AssetEntry } from "./handles";
import type { ComposerOption } from "./state";
import styles from "./Panel.module.css";

/** References carry a variant (hint) and show square; characters round. */
export function AssetThumb({
  option,
  size,
}: {
  option: ComposerOption;
  size: "small" | "large" | "fill";
}) {
  const [failed, setFailed] = useState(false);
  const shape = option.hint ? styles.square : styles.round;
  const className = `${styles.thumb} ${styles[size]} ${shape}`;
  if (!option.image || failed)
    return (
      <span aria-hidden="true" className={`${className} ${styles.initials}`}>
        {option.label.slice(0, 2)}
      </span>
    );
  return (
    <img
      alt=""
      className={className}
      draggable={false}
      loading="lazy"
      onError={() => setFailed(true)}
      referrerPolicy="no-referrer"
      src={option.image}
    />
  );
}

export const assetSubtitle = (option: ComposerOption) =>
  option.hint ? `@${option.value} · ${option.hint}` : `@${option.value}`;

export function AssetRow({
  option,
  large = false,
}: {
  option: ComposerOption;
  large?: boolean;
}) {
  return (
    <span className={styles.assetRow}>
      <AssetThumb option={option} size={large ? "large" : "small"} />
      <span className={styles.assetText}>
        <span className={large ? styles.assetNameLarge : styles.assetName}>
          {option.label}
        </span>
        <span className={styles.assetHint}>{assetSubtitle(option)}</span>
      </span>
    </span>
  );
}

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
