/** A file in a chat or a review: its icon by type, or a small picture of it,
 * its name and a line on it, and, when it can be shown, an eye that opens it at
 * the right. */
import { CutHint } from "../shared/Hint";
import { useEffect, useState } from "react";
import { EyeIcon } from "../../src/shared/design-system/icons";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { thumbnail } from "../files/thumbnails";
import { FileIcon, fileKind } from "../shared/FileIcon";
import kinds from "../shared/FileIcon.module.css";
import styles from "./Viewer.module.css";

/** Where a card's small picture is drawn from: the picture's or video's own
 * bytes, and a key that changes when they do. */
export type CardPicture = Readonly<{ key: string; url: string }>;

function useThumbnail(
  picture: CardPicture | undefined,
  kind: "image" | "video" | undefined,
) {
  const { key, url } = picture ?? {};
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    setSrc(undefined);
    if (!key || !url || !kind) return;
    let live = true;
    void thumbnail(key, url, kind).then((made) => live && setSrc(made?.src));
    return () => {
      live = false;
    };
  }, [key, url, kind]);
  return src;
}

export function DocumentCard({
  name,
  detail,
  picture,
  loading = false,
  shown = false,
  onPreview,
  testId,
}: {
  name: string;
  detail?: string | undefined;
  picture?: CardPicture | undefined;
  /** The file is still being looked up, so its eye waits. */
  loading?: boolean;
  /** Its preview is the one open. */
  shown?: boolean;
  /** Absent for a file that can't be previewed: the card then has no eye. */
  onPreview?: (() => void) | undefined;
  testId: string;
}) {
  const kind = fileKind(name);
  const small = useThumbnail(
    picture,
    kind === "image" || kind === "video" ? kind : undefined,
  );
  return (
    <div className={styles.card} data-testid={testId}>
      <span className={`${styles.cardIcon} ${kinds.tinted}`} data-kind={kind}>
        {small ? <img alt="" src={small} /> : <FileIcon kind={kind} />}
      </span>
      <span className={styles.cardText}>
        <CutHint text={name}>
          <span className={styles.cardName}>{name}</span>
        </CutHint>
        {detail && <span className={styles.cardDetail}>{detail}</span>}
      </span>
      {onPreview && (
        <IconButton
          size="sm"
          shape="round"
          aria-label={`Preview ${name}`}
          aria-pressed={shown}
          title="Preview"
          icon={<EyeIcon size={18} aria-hidden="true" />}
          disabled={loading}
          onClick={onPreview}
        />
      )}
    </div>
  );
}
