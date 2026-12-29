/** Why there is nothing to show, where it would have been. */
import type { ReactNode } from "react";
import { WarningCircleIcon } from "../../../src/shared/design-system/icons/index";
import styles from "./Database.module.css";

export type NoticeText = { title?: string; text?: ReactNode };

export function Notice({ title, text }: NoticeText) {
  return (
    <div className={styles.notice} role="alert">
      <WarningCircleIcon size={16} aria-hidden="true" />
      <div>
        {title ? <strong>{title}</strong> : null}
        {text ? <p>{text}</p> : null}
      </div>
    </div>
  );
}
