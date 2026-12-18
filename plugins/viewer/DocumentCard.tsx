/** A file the viewer opens, as 0.X's chat shows one: its icon, name and size,
 * and an eye that opens it in the conversation's side tab. */
import { EyeIcon, FileTextIcon } from "../../src/shared/design-system/icons";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import styles from "./Viewer.module.css";

export function DocumentCard({
  name,
  detail,
  canPreview,
  onPreview,
  testId,
}: {
  name: string;
  detail?: string | undefined;
  canPreview: boolean;
  onPreview(): void;
  testId: string;
}) {
  return (
    <div className={styles.card} data-testid={testId}>
      <span className={styles.cardIcon}>
        <FileTextIcon size={18} aria-hidden="true" />
      </span>
      <span className={styles.cardText}>
        <span className={styles.cardName} title={name}>
          {name}
        </span>
        {detail && <span className={styles.cardDetail}>{detail}</span>}
      </span>
      <IconButton
        size="sm"
        shape="round"
        aria-label={`Preview ${name}`}
        title="Preview"
        icon={<EyeIcon size={18} aria-hidden="true" />}
        disabled={!canPreview}
        onClick={onPreview}
      />
    </div>
  );
}
