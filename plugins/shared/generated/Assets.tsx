/** How an agent's assets (mage characters and references, imagine voices)
 * look: in the panel's menus, the `@` suggestions, the tiles above the
 * composer and a prompt's list. Ported from 0.X's `HarnessAssets.tsx`. */
import { useState } from "react";
import type { ComposerOption } from "./state";
import styles from "./Assets.module.css";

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
