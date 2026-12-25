/** A picture or video in a preview: whole, and never larger than it is. */
import styles from "./Viewer.module.css";

export type MediaKind = "image" | "video";

export function Media({
  kind,
  name,
  source,
}: {
  kind: MediaKind;
  name: string;
  source: string;
}) {
  return (
    <div className={styles.media} data-testid={`viewer-${kind}`}>
      {kind === "video" ? (
        // biome-ignore lint/a11y/useMediaCaption: a file someone shared; it carries no captions
        <video controls playsInline preload="metadata" src={source} />
      ) : (
        <img alt={name} src={source} />
      )}
    </div>
  );
}
